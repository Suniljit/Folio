from datetime import timedelta
from unittest.mock import AsyncMock, patch

import pytest

from backend.flags import market_today
from backend.ibkr_client import OptionQuote


def _quote(price, **greeks) -> AsyncMock:
    return AsyncMock(return_value=OptionQuote(price=price, **greeks))


def valid_trade(**overrides) -> dict:
    expiration = market_today() + timedelta(days=30)
    open_date = market_today().isoformat()
    trade = {
        "origin": "Sunil",
        "open_date": open_date,
        "ticker": "NVDA",
        "strategy": "CSP",
        "option_type": "put",
        "direction": "short",
        "expiration_date": expiration.isoformat(),
        "buying_power": 10000.0,
        "buy_price": 625.0,
        "fees": 1.0,
        "rolls_credit": 2.0,
        "last_trade_date": "",
        "strike": 100,
        "entry_price": 6.25,
        "contracts": 1,
    }
    trade.update(overrides)
    return trade


def test_get_option_trades_empty_db(client):
    response = client.get("/api/options-trades")

    assert response.status_code == 200
    assert response.json()["option_trades"] == []


def test_create_option_trade_appears_in_get(client):
    with patch("backend.api.options_trades.fetch_option_quote", new=_quote(8.0)):
        created = client.post("/api/options-trades", json=valid_trade())
        assert created.status_code == 201

        response = client.get("/api/options-trades")

    trades = response.json()["option_trades"]
    assert len(trades) == 1
    assert trades[0]["ticker"] == "NVDA"


def test_computed_fields_match_formulas_for_short(client):
    with patch("backend.api.options_trades.fetch_option_quote", new=_quote(8.0)):
        response = client.post("/api/options-trades", json=valid_trade(direction="short"))

    row = response.json()
    entry_value = 1 * 6.25 * 100
    pl_open = (6.25 - 8.0) * 100 * 1
    total_pl = pl_open + 2.0 - 1.0
    assert row["entry_value"] == entry_value
    assert row["remaining_dte"] == 30
    assert row["current_price"] == 8.0
    assert row["pl_open"] == pl_open
    assert row["pct_pl"] == pl_open / entry_value
    assert row["total_pl"] == total_pl
    assert row["roi"] == total_pl / 10000.0


def test_computed_fields_match_formulas_for_long(client):
    with patch("backend.api.options_trades.fetch_option_quote", new=_quote(8.0)):
        response = client.post(
            "/api/options-trades", json=valid_trade(option_type="call", direction="long")
        )

    row = response.json()
    entry_value = 1 * 6.25 * 100
    pl_open = (8.0 - 6.25) * 100 * 1
    total_pl = pl_open + 2.0 - 1.0
    assert row["entry_value"] == entry_value
    assert row["pl_open"] == pl_open
    assert row["pct_pl"] == pl_open / entry_value
    assert row["total_pl"] == total_pl
    assert row["roi"] == total_pl / 10000.0


def test_total_pl_of_a_rolled_put_uses_the_first_premium(client):
    with patch("backend.api.options_trades.fetch_option_quote", new=_quote(30.0)):
        row = client.post(
            "/api/options-trades",
            json=valid_trade(buy_price=800, rolls_credit=-900, entry_price=50.0, fees=1.0),
        ).json()

    assert row["pl_open"] == 2000  # the latest put on its own is up
    assert row["total_pl"] == 800 - 900 - 3000 - 1  # the position is not


def test_update_option_trade_changes_fields_and_keeps_id(client):
    with patch("backend.api.options_trades.fetch_option_quote", new=_quote(8.0)):
        created = client.post("/api/options-trades", json=valid_trade()).json()

        response = client.put(
            f"/api/options-trades/{created['id']}",
            json=valid_trade(strike=110),
        )

    assert response.status_code == 200
    row = response.json()
    assert row["id"] == created["id"]
    assert row["strike"] == 110


def test_update_nonexistent_option_trade_returns_404(client):
    response = client.put("/api/options-trades/999", json=valid_trade())
    assert response.status_code == 404


def test_delete_option_trade_removes_it(client):
    with patch("backend.api.options_trades.fetch_option_quote", new=_quote(8.0)):
        created = client.post("/api/options-trades", json=valid_trade()).json()

        delete_response = client.delete(f"/api/options-trades/{created['id']}")
        assert delete_response.status_code == 204

        get_response = client.get("/api/options-trades")

    assert get_response.json()["option_trades"] == []


def test_delete_nonexistent_option_trade_returns_404(client):
    response = client.delete("/api/options-trades/999")
    assert response.status_code == 404


def test_missing_price_leaves_pl_blank_and_flags_disconnected(client):
    with (
        patch("backend.api.options_trades.fetch_option_quote", new=AsyncMock(return_value=None)),
        patch("backend.api.options_trades.ensure_connected", new=AsyncMock(return_value=False)),
    ):
        client.post("/api/options-trades", json=valid_trade())
        response = client.get("/api/options-trades")

    body = response.json()
    assert body["ibkr_connected"] is False
    row = body["option_trades"][0]
    for field in ("current_price", "pl_open", "pct_pl", "total_pl", "roi"):
        assert row[field] is None


@pytest.mark.parametrize(
    ("status", "close_price", "expected_price"),
    [("closed", 2.0, 2.0), ("expired", None, 0.0), ("assigned", None, 0.0)],
)
def test_finished_trades_are_not_priced_live(client, status, close_price, expected_price):
    fetch = AsyncMock(return_value=8.0)
    with patch("backend.api.options_trades.fetch_option_quote", new=fetch):
        row = client.post(
            "/api/options-trades",
            json=valid_trade(status=status, close_price=close_price),
        ).json()

    fetch.assert_not_called()
    assert row["current_price"] == expected_price
    assert row["pl_open"] == (6.25 - expected_price) * 100


def test_closed_trade_requires_close_price(client):
    response = client.post("/api/options-trades", json=valid_trade(status="closed"))
    assert response.status_code == 422


def test_reopening_a_trade_clears_closing_fields(client):
    with patch("backend.api.options_trades.fetch_option_quote", new=_quote(8.0)):
        row = client.post(
            "/api/options-trades",
            json=valid_trade(close_price=1.0, close_date=market_today().isoformat()),
        ).json()

    assert row["status"] == "open"
    assert row["close_price"] is None
    assert row["close_date"] == ""


def test_ibkr_connected_flag_true_when_connection_succeeds(client):
    with (
        patch("backend.api.options_trades.fetch_option_quote", new=_quote(8.0)),
        patch("backend.api.options_trades.ensure_connected", new=AsyncMock(return_value=True)),
    ):
        client.post("/api/options-trades", json=valid_trade())
        response = client.get("/api/options-trades")

    assert response.json()["ibkr_connected"] is True


def test_missing_origin_is_rejected(client):
    response = client.post("/api/options-trades", json=valid_trade(origin="  "))
    assert response.status_code == 422


def test_missing_strategy_is_rejected(client):
    response = client.post("/api/options-trades", json=valid_trade(strategy=""))
    assert response.status_code == 422


def test_invalid_ticker_is_rejected(client):
    response = client.post("/api/options-trades", json=valid_trade(ticker="TOOLONG"))
    assert response.status_code == 422


def test_invalid_option_type_is_rejected(client):
    response = client.post("/api/options-trades", json=valid_trade(option_type="straddle"))
    assert response.status_code == 422


def test_invalid_direction_is_rejected(client):
    response = client.post("/api/options-trades", json=valid_trade(direction="sideways"))
    assert response.status_code == 422


def test_blank_open_date_is_rejected(client):
    response = client.post("/api/options-trades", json=valid_trade(open_date=""))
    assert response.status_code == 422


def test_blank_expiration_date_is_rejected(client):
    response = client.post("/api/options-trades", json=valid_trade(expiration_date=""))
    assert response.status_code == 422


def test_expiration_before_open_date_is_rejected(client):
    open_date = market_today().isoformat()
    expiration_before_open = (market_today() - timedelta(days=1)).isoformat()
    response = client.post(
        "/api/options-trades",
        json=valid_trade(open_date=open_date, expiration_date=expiration_before_open),
    )
    assert response.status_code == 422


def test_invalid_last_trade_date_is_rejected(client):
    response = client.post("/api/options-trades", json=valid_trade(last_trade_date="not-a-date"))
    assert response.status_code == 422


def test_blank_last_trade_date_is_allowed(client):
    with patch("backend.api.options_trades.fetch_option_quote", new=_quote(8.0)):
        response = client.post("/api/options-trades", json=valid_trade(last_trade_date=""))

    assert response.status_code == 201


def test_zero_strike_is_rejected(client):
    response = client.post("/api/options-trades", json=valid_trade(strike=0))
    assert response.status_code == 422


def test_zero_entry_price_is_rejected(client):
    response = client.post("/api/options-trades", json=valid_trade(entry_price=0))
    assert response.status_code == 422


def test_zero_contracts_is_rejected(client):
    response = client.post("/api/options-trades", json=valid_trade(contracts=0))
    assert response.status_code == 422


def test_fractional_contracts_is_rejected(client):
    response = client.post("/api/options-trades", json=valid_trade(contracts=1.5))
    assert response.status_code == 422


def test_zero_buying_power_is_rejected(client):
    response = client.post("/api/options-trades", json=valid_trade(buying_power=0))
    assert response.status_code == 422


def test_zero_buy_price_is_rejected(client):
    response = client.post("/api/options-trades", json=valid_trade(buy_price=0))
    assert response.status_code == 422


def test_negative_fees_is_rejected(client):
    response = client.post("/api/options-trades", json=valid_trade(fees=-1))
    assert response.status_code == 422


def test_zero_fees_is_allowed(client):
    with patch("backend.api.options_trades.fetch_option_quote", new=_quote(8.0)):
        response = client.post("/api/options-trades", json=valid_trade(fees=0))

    assert response.status_code == 201


def test_negative_rolls_credit_reduces_total_pl(client):
    with patch("backend.api.options_trades.fetch_option_quote", new=_quote(8.0)):
        response = client.post("/api/options-trades", json=valid_trade(rolls_credit=-50))

    assert response.status_code == 201
    assert response.json()["total_pl"] == (6.25 - 8.0) * 100 - 50 - 1.0


def test_open_short_put_below_strike_with_no_time_value_is_flagged(client):
    quote = _quote(10.05, delta=-0.95, theta=-0.01, underlying_price=90.0)
    with patch("backend.api.options_trades.fetch_option_quote", new=quote):
        row = client.post("/api/options-trades", json=valid_trade()).json()

    assert row["delta"] == -0.95
    assert row["theta"] == -0.01
    assert row["extrinsic_value"] == 0.05
    assert row["flags"] == ["exercise_risk", "past_strike"]


def test_decayed_put_near_expiry_hits_target_without_exercise_risk(client):
    soon = (market_today() + timedelta(days=3)).isoformat()
    with patch(
        "backend.api.options_trades.fetch_option_quote",
        new=_quote(0.05, underlying_price=120.0),
    ):
        row = client.post("/api/options-trades", json=valid_trade(expiration_date=soon)).json()

    assert row["extrinsic_value"] == 0.05
    assert row["flags"] == ["profit_target", "near_expiry"]


def test_past_strike_uses_the_stock_price_when_ibkr_is_unavailable(client, stock_price):
    stock_price.side_effect = lambda t: {t[0]: 90.0}
    with patch("backend.api.options_trades.fetch_option_quote", new=AsyncMock(return_value=None)):
        row = client.post("/api/options-trades", json=valid_trade()).json()

    assert row["extrinsic_value"] is None
    assert row["flags"] == ["past_strike"]


def test_finished_trades_have_no_flags(client):
    row = client.post("/api/options-trades", json=valid_trade(status="expired")).json()

    assert row["flags"] == []
    assert row["extrinsic_value"] is None


def test_sold_put_reports_breakeven_and_share_of_premium(client):
    quote = AsyncMock(return_value=OptionQuote(price=8.0, underlying_price=105.0))
    with patch("backend.api.options_trades.fetch_option_quote", new=quote):
        row = client.post("/api/options-trades", json=valid_trade()).json()

    # $625 premium + $2 roll credit - $1 fees, over 100 shares, below the strike.
    assert row["breakeven"] == pytest.approx(100 - 6.26)
    assert row["pct_of_premium"] == pytest.approx(row["total_pl"] / 627.0)
    assert row["strike_distance"] == pytest.approx(0.05)


def test_bought_option_has_no_breakeven(client):
    with patch("backend.api.options_trades.fetch_option_quote", new=_quote(8.0)):
        row = client.post("/api/options-trades", json=valid_trade(direction="long")).json()

    assert row["breakeven"] is None
    assert row["pct_of_premium"] == pytest.approx(row["total_pl"] / 625.0)


def test_premium_left_is_time_value_per_month_on_buying_power(client):
    # $6.00 option, $5.00 of it past the strike: only $1.00 is left to earn by holding.
    quote = _quote(6.0, underlying_price=95.0)
    with patch("backend.api.options_trades.fetch_option_quote", new=quote):
        row = client.post("/api/options-trades", json=valid_trade()).json()

    assert row["premium_left"] == 100.0
    assert row["premium_left_per_month"] == pytest.approx(0.01)
