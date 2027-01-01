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
        "unsold": 0,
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


def test_assigned_put_counts_the_share_sale_once_entered(client):
    trade = create(client, status="assigned", close_date="2026-10-31")
    assert (trade["total_pl"], results(client)["total"]["unsold"]) == (499.0, 1)

    sold = client.put(
        f"/api/options-trades/{trade['id']}", json=trade | {"share_sale_price": 92.0}
    ).json()

    # 500 premium, less 8 x 100 on the shares, less 1 in fees.
    assert sold["total_pl"] == -301.0
    total = results(client)["total"]
    assert (total["pl"], total["wins"], total["unsold"]) == (-301.0, 0, 0)
    # Premium income still leaves the shares out.
    assert client.get("/api/insights/premium").json()["total"] == 499.0


def test_share_sale_price_is_dropped_unless_a_sold_put_is_assigned(client):
    assert create(client, status="expired", share_sale_price=92.0)["share_sale_price"] is None
    assert (
        create(client, status="assigned", option_type="call", share_sale_price=92.0)[
            "share_sale_price"
        ]
        is None
    )


def test_running_profit_and_usual_sizes(client):
    # Two trades finish on the same day, one of them later at a loss.
    create(client, status="expired", close_date="2026-10-31")
    create(client, ticker="AAPL", status="expired", close_date="2026-10-31")
    create(
        client,
        ticker="AMD",
        status="closed",
        close_date="2026-11-10",
        close_price=8.0,
        expiration_date="2026-12-18",
    )

    body = results(client)

    assert body["running"] == [
        {"date": "2026-10-31", "pl": 998.0, "total": 998.0},
        {"date": "2026-11-10", "pl": -301.0, "total": 697.0},
    ]
    assert (body["average_win"], body["average_loss"]) == (499.0, -301.0)
    assert body["average_days_held"] == pytest.approx(33.33)


def test_no_running_profit_without_finished_trades(client):
    create(client)

    body = results(client)

    assert body["running"] == []
    assert body["average_win"] is body["average_loss"] is body["average_days_held"] is None
