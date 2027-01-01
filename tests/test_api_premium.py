from unittest.mock import patch

from tests.test_api_options_trades import valid_trade


def create_trade(client, **overrides) -> int:
    trade = valid_trade(
        open_date="2026-10-05", expiration_date="2027-03-19", rolls_credit=0.0, **overrides
    )
    with patch("backend.api.options_trades.fetch_option_quote", return_value=None):
        response = client.post("/api/options-trades", json=trade)
    assert response.status_code == 201
    return response.json()["id"]


def test_premium_empty(client):
    body = client.get("/api/insights/premium").json()

    assert body["months"] == []
    assert body["total"] == 0


def test_premium_counts_each_movement_in_its_month(client):
    trade_id = create_trade(client)
    with patch("backend.api.options_trades.fetch_option_quote", return_value=None):
        rolled = client.post(
            f"/api/options-trades/{trade_id}/rolls",
            json={
                "roll_date": "2026-11-10",
                "buyback_price": 2.0,
                "new_strike": 95,
                "new_expiration": "2027-04-16",
                "new_premium": 5.0,
                "fees": 1.5,
            },
        )
    assert rolled.status_code == 201

    body = client.get("/api/insights/premium").json()

    november, october = body["months"]
    assert october == {"month": "2026-10", "by_ticker": {"NVDA": 624.0}, "total": 624.0}
    assert november["by_ticker"] == {"NVDA": 298.5}
    assert body["total"] == 922.5


def test_premium_leaves_out_assigned_share_losses(client):
    trade_id = create_trade(client)
    with patch("backend.api.options_trades.fetch_option_quote", return_value=None):
        rolled = client.post(
            f"/api/options-trades/{trade_id}/rolls",
            json={
                "roll_date": "2026-11-10",
                "assigned": True,
                "share_sale_price": 80.0,
                "new_strike": 95,
                "new_expiration": "2027-04-16",
                "new_premium": 5.0,
            },
        )
    assert rolled.status_code == 201

    body = client.get("/api/insights/premium").json()

    assert body["months"][0]["by_ticker"] == {"NVDA": 500.0}


def test_premium_keeps_hand_entered_roll_credit_undated(client):
    with patch("backend.api.options_trades.fetch_option_quote", return_value=None):
        client.post(
            "/api/options-trades",
            json=valid_trade(
                open_date="2026-10-05", expiration_date="2027-03-19", rolls_credit=-50.0
            ),
        )

    body = client.get("/api/insights/premium").json()

    assert body["undated"] == {"NVDA": -50.0}
    assert body["totals_by_ticker"] == {"NVDA": 574.0}
