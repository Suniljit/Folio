from unittest.mock import patch

import pytest

from tests.test_api_options_trades import valid_trade


@pytest.fixture(autouse=True)
def no_quotes():
    with patch("backend.api.options_trades.fetch_option_quote", return_value=None):
        yield


def create(client, **overrides) -> dict:
    fields = {
        "open_date": "2026-10-01",
        "expiration_date": "2026-10-31",
        "rolls_credit": 0.0,
        "contracts": 1,
        "strike": 100,
        "entry_price": 5.0,
        "buy_price": 500,
        "fees": 1.0,
        "buying_power": 10000,
    }
    response = client.post("/api/options-trades", json=valid_trade(**(fields | overrides)))
    assert response.status_code == 201, response.text
    return response.json()


def results(client) -> dict:
    return client.get("/api/insights/results").json()


def test_no_finished_trades(client):
    create(client)

    body = results(client)

    assert body["total"]["trades"] == 0
    assert body["total"]["return_per_month"] is None
    assert body["by_month"] == []


def test_adds_up_finished_trades(client):
    # Expired after 30 days: keeps 500 less 1 in fees.
    expired = create(client, status="expired", close_date="2026-10-31", origin="Adam")
    # Bought back at 8.00 after 15 days: 500 - 800 - 1.
    closed = create(
        client,
        ticker="AAPL",
        origin="Bang",
        status="closed",
        close_date="2026-11-15",
        close_price=8.0,
        open_date="2026-10-31",
        expiration_date="2026-12-18",
    )

    body = results(client)

    assert (expired["total_pl"], closed["total_pl"]) == (499.0, -301.0)
    assert body["total"] == {
        "label": "Total",
        "trades": 2,
        "wins": 1,
        "assigned": 0,
        "pl": 198.0,
        # 198 over 10,000 for one month and 10,000 for half a month.
        "return_per_month": pytest.approx(198 / 15000),
    }
    assert [(g["label"], g["pl"]) for g in body["by_month"]] == [
        ("2026-11", -301.0),
        ("2026-10", 499.0),
    ]
    assert [g["label"] for g in body["by_ticker"]] == ["NVDA", "AAPL"]
    assert [g["label"] for g in body["by_origin"]] == ["Adam", "Bang"]
    assert expired["return_per_month"] == pytest.approx(0.0499)


def test_rolled_trade_matches_its_own_total(client):
    trade = create(client, expiration_date="2027-03-19", rolls_credit=-40.0)
    rolled = client.post(
        f"/api/options-trades/{trade['id']}/rolls",
        json={
            "roll_date": "2026-11-10",
            "assigned": True,
            "share_sale_price": 90.0,
            "new_strike": 95,
            "new_expiration": "2027-04-16",
            "new_premium": 12.0,
            "fees": 2.0,
        },
    ).json()
    finished = client.put(
        f"/api/options-trades/{trade['id']}",
        json=rolled | {"status": "expired", "close_date": "2027-04-16"},
    ).json()

    assert results(client)["total"]["pl"] == finished["total_pl"]


def test_open_trade_has_no_return_per_month(client):
    assert create(client)["return_per_month"] is None
