from datetime import date, timedelta
from unittest.mock import AsyncMock, patch

import pytest

from backend.flags import market_today
from backend.ibkr_client import (
    ChainError,
    OptionQuote,
    RollQuotes,
    pick_expirations,
    pick_strikes,
)
from tests.test_api_options_trades import valid_trade

EXPIRY = market_today() + timedelta(days=5)


@pytest.fixture(autouse=True)
def option_mark():
    quote = AsyncMock(return_value=OptionQuote(price=5.0))
    with patch("backend.api.options_trades.fetch_option_quote", new=quote):
        yield


def create(client, **overrides) -> dict:
    trade = valid_trade(
        open_date=(market_today() - timedelta(days=10)).isoformat(),
        expiration_date=EXPIRY.isoformat(),
        strike=100,
        entry_price=3.0,
        buy_price=300.0,
        contracts=2,
        fees=2.0,
        rolls_credit=50.0,
        **overrides,
    )
    return client.post("/api/options-trades", json=trade).json()


def lookup(**kwargs):
    return patch("backend.api.options_trades.fetch_roll_quotes", new=AsyncMock(**kwargs))


def test_net_credit_and_breakeven_for_each_candidate(client):
    trade = create(client)
    later = (EXPIRY + timedelta(days=14)).isoformat()
    quotes = RollQuotes(
        current=OptionQuote(price=5.0, live=True),
        candidates=[
            (later, 95.0, OptionQuote(price=4.0, delta=-0.3)),
            (later, 90.0, OptionQuote(price=None)),
        ],
    )

    with lookup(return_value=quotes):
        body = client.get(f"/api/options-trades/{trade['id']}/roll-candidates").json()

    assert body["buyback_price"] == 5.0
    assert body["buyback_live"] is True
    # The unpriced strike is left out.
    assert body["candidates"] == [
        {
            "expiration_date": later,
            "strike": 95.0,
            "premium": 4.0,
            "live": False,
            "delta": -0.3,
            "net_credit": -200.0,
            # 95 - (300 first premium + 50 credit - 200 debit - 2 fees) / 200
            "breakeven": 94.26,
            "days_later": 14,
        }
    ]


def test_breakeven_matches_the_trade_after_recording_that_roll(client):
    trade = create(client)
    later = (EXPIRY + timedelta(days=30)).isoformat()
    quotes = RollQuotes(
        current=OptionQuote(price=5.0), candidates=[(later, 95.0, OptionQuote(price=6.5))]
    )
    with lookup(return_value=quotes):
        body = client.get(f"/api/options-trades/{trade['id']}/roll-candidates").json()
    offered = body["candidates"][0]

    rolled = client.post(
        f"/api/options-trades/{trade['id']}/rolls",
        json={
            "roll_date": market_today().isoformat(),
            "buyback_price": 5.0,
            "new_strike": 95,
            "new_expiration": later,
            "new_premium": 6.5,
            "fees": 0,
        },
    ).json()

    assert rolled["breakeven"] == pytest.approx(offered["breakeven"])


def test_a_lookup_failure_says_why(client):
    trade = create(client)

    with lookup(side_effect=ChainError("TWS is not connected. Open it, then try again.")):
        response = client.get(f"/api/options-trades/{trade['id']}/roll-candidates")

    assert response.status_code == 503
    assert response.json()["detail"].startswith("TWS is not connected")


def test_no_price_for_the_held_option(client):
    trade = create(client)

    with lookup(return_value=RollQuotes(current=OptionQuote(price=None), candidates=[])):
        response = client.get(f"/api/options-trades/{trade['id']}/roll-candidates")

    assert response.status_code == 503


@pytest.mark.parametrize(
    "overrides",
    [{"direction": "long"}, {"status": "closed", "close_price": 1.0}],
)
def test_only_an_open_sold_option_has_candidates(client, overrides):
    trade = create(client, **overrides)

    response = client.get(f"/api/options-trades/{trade['id']}/roll-candidates")

    assert response.status_code == 409


def test_pick_expirations_takes_about_a_week_two_weeks_and_a_month_on():
    listed = ["20270108", "20270115", "20270122", "20270129", "20270219"]

    assert pick_expirations(listed, date(2027, 1, 8)) == ["20270115", "20270122", "20270219"]


def test_pick_expirations_does_not_repeat_one():
    assert pick_expirations(["20270219", "20270319"], date(2027, 1, 15)) == [
        "20270219",
        "20270319",
    ]


def test_pick_strikes_moves_away_from_the_money():
    strikes = [85.0, 90.0, 95.0, 100.0, 105.0, 110.0, 115.0]

    assert pick_strikes(strikes, "put", 100) == [100.0, 95.0, 90.0]
    assert pick_strikes(strikes, "call", 100) == [100.0, 105.0, 110.0]
