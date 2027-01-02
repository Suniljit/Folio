from datetime import timedelta
from unittest.mock import AsyncMock, patch

import pytest

from backend.api.ibkr_import import _to_trade
from backend.flags import market_today
from backend.ibkr_client import OptionQuote
from backend.ibkr_import import ImportedTrade
from backend.models import OptionTrade
from tests.test_api_options_trades import valid_trade

LATER = (market_today() + timedelta(days=30)).isoformat()


@pytest.fixture(autouse=True)
def option_mark():
    quote = AsyncMock(return_value=OptionQuote(price=5.0, delta=-0.27))
    with patch("backend.api.options_trades.fetch_option_quote", new=quote):
        yield


def add(client, **overrides):
    trade = valid_trade(
        **{"open_date": market_today().isoformat(), "expiration_date": LATER, **overrides}
    )
    return client.post("/api/options-trades", json=trade)


def test_notes_and_delta_are_saved_and_can_be_edited(client):
    body = add(client, notes="  Happy to own it  ", entry_delta=-0.2).json()

    assert (body["notes"], body["entry_delta"]) == ("Happy to own it", 0.2)

    updated = client.put(
        f"/api/options-trades/{body['id']}",
        json=valid_trade(expiration_date=LATER, notes="Changed my mind", entry_delta=None),
    ).json()

    assert (updated["notes"], updated["entry_delta"]) == ("Changed my mind", None)


@pytest.mark.parametrize("days_ahead", [0, 1])
def test_a_blank_delta_is_taken_from_tws_on_the_day(client, days_ahead):
    opened = (market_today() + timedelta(days=days_ahead)).isoformat()

    assert add(client, open_date=opened).json()["entry_delta"] == 0.27


def test_an_older_trade_does_not_take_todays_delta(client):
    opened = (market_today() - timedelta(days=1)).isoformat()

    assert add(client, open_date=opened).json()["entry_delta"] is None


@pytest.mark.parametrize("delta", [1.5, -27])
def test_delta_outside_the_range_is_rejected(client, delta):
    assert add(client, entry_delta=delta).status_code == 422


def test_finished_trades_are_grouped_by_delta(client):
    closed = {"status": "closed", "close_price": 1.0}
    for delta in (0.41, 0.19, 0.30, None, 0.2):
        add(client, entry_delta=delta, open_date="2026-01-05", **closed)
    add(client, direction="long", entry_delta=0.5, **closed)

    groups = client.get("/api/insights/results").json()["by_delta"]

    assert [(g["label"], g["trades"]) for g in groups] == [
        ("Under 0.20", 1),
        ("0.20 to 0.29", 1),
        ("0.30 to 0.39", 1),
        ("0.40 and over", 1),
        ("Not recorded", 1),
        ("Bought options", 1),
    ]


def test_an_ibkr_update_keeps_notes_and_delta():
    imported = ImportedTrade(
        ticker="AAPL",
        option_type="put",
        direction="short",
        open_date="2026-01-05",
        strike=200.0,
        expiration_date="2026-02-20",
        entry_price=3.0,
        buy_price=300.0,
        contracts=1,
        fees=1.0,
        status="open",
        close_date="",
        close_price=None,
        execution_ids={"1"},
    )
    existing = OptionTrade(
        origin="Adam",
        ticker="AAPL",
        strategy="CSP",
        contracts=1,
        buying_power=20000,
        notes="Mine",
        entry_delta=0.25,
    )

    updated = _to_trade(imported, "Sunil", existing)

    assert (updated.notes, updated.entry_delta) == ("Mine", 0.25)
    assert _to_trade(imported, "Sunil", None).notes == ""
