from datetime import UTC, date, datetime, timedelta
from unittest.mock import patch

import pytest

from backend import events
from backend.flags import market_today


@pytest.fixture(autouse=True)
def empty_cache():
    events._cache.clear()


def _epoch(moment: datetime) -> int:
    return int(moment.timestamp())


def _add_holding(client, ticker):
    body = {"company_name": ticker, "ticker": ticker, "shares_owned": 1, "avg_price": 1, "fees": 0}
    assert client.post("/api/holdings", json=body).status_code == 201


def test_dates_are_read_in_the_right_time_zone():
    raw = events.parse_events(
        {
            # 21:00 UTC is still 28 January in New York.
            "earningsTimestampStart": _epoch(datetime(2027, 1, 28, 21, tzinfo=UTC)),
            "isEarningsDateEstimate": True,
            # UTC midnight must not slip back to the day before.
            "exDividendDate": _epoch(datetime(2027, 2, 5, tzinfo=UTC)),
        }
    )

    assert raw.earnings == (date(2027, 1, 28),)
    assert raw.earnings_estimated
    assert raw.ex_dividend == date(2027, 2, 5)


def test_returns_only_upcoming_dates(client):
    _add_holding(client, "AAPL")
    today = market_today()
    raw = events.RawEvents(
        earnings=(today - timedelta(days=80), today + timedelta(days=10)),
        ex_dividend=today - timedelta(days=1),
    )

    with patch.object(events, "_fetch", return_value=raw):
        body = client.get("/api/events").json()

    assert body["events"]["AAPL"] == {
        "earnings_date": (today + timedelta(days=10)).isoformat(),
        "earnings_estimated": False,
        "ex_dividend_date": None,
        "available": True,
    }


def test_a_failed_lookup_is_marked_unavailable(client):
    _add_holding(client, "AAPL")

    with patch("backend.events.yf.Ticker", side_effect=RuntimeError("offline")):
        body = client.get("/api/events").json()

    assert body["events"]["AAPL"]["available"] is False
    assert body["events"]["AAPL"]["earnings_date"] is None


def test_lookups_are_cached(client):
    _add_holding(client, "AAPL")

    with patch.object(events, "_fetch", return_value=events.RawEvents()) as fetch:
        client.get("/api/events")
        client.get("/api/events")

    fetch.assert_called_once_with("AAPL")


def test_looks_up_a_ticker_not_yet_held(client):
    today = market_today()
    raw = events.RawEvents(earnings=(today + timedelta(days=10),))

    with patch.object(events, "_fetch", return_value=raw):
        body = client.get("/api/events/NVDA").json()

    assert body["earnings_date"] == (today + timedelta(days=10)).isoformat()


def test_rejects_something_that_is_not_a_ticker(client):
    assert client.get("/api/events/nvda%20corp").status_code == 422
