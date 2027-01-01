from datetime import timedelta
from unittest.mock import AsyncMock, patch

import pytest

from backend.db import get_option_rolls, get_option_trade
from backend.flags import market_today
from backend.ibkr_client import OptionQuote
from backend.rolls import cash_movements
from tests.test_api_options_trades import valid_trade

LATER = (market_today() + timedelta(days=60)).isoformat()


@pytest.fixture(autouse=True)
def option_mark():
    quote = AsyncMock(return_value=OptionQuote(price=35.06))
    with patch("backend.api.options_trades.fetch_option_quote", new=quote):
        yield


def create(client, **overrides) -> dict:
    trade = valid_trade(
        **{
            "strike": 205,
            "entry_price": 7.2,
            "buy_price": 720.0,
            "fees": 0.69,
            "rolls_credit": 0,
            **overrides,
        }
    )
    return client.post("/api/options-trades", json=trade).json()


def roll(**overrides) -> dict:
    return {
        "roll_date": market_today().isoformat(),
        "new_strike": 205,
        "new_expiration": LATER,
        "new_premium": 57.5,
        "buyback_price": 56.5,
        "fees": 1.32,
        **overrides,
    }


ASSIGNED = {
    "assigned": True,
    "buyback_price": None,
    "share_sale_price": 122.28,
    "new_strike": 180,
    "new_premium": 57.88,
    "fees": 1.42,
}


def test_roll_without_assignment(client):
    trade = create(client)

    response = client.post(f"/api/options-trades/{trade['id']}/rolls", json=roll())

    assert response.status_code == 201
    body = response.json()
    assert body["rolls"][0]["net"] == 100.0
    assert body["entry_price"] == 57.5
    assert body["expiration_date"] == LATER
    assert body["buy_price"] == 720.0
    assert body["status"] == "open"


def test_sample_trade_rolled_twice_matches_the_spreadsheet(client):
    # The NVDA trade opened 15 Oct in Sunil's workbook: total P/L -3,949.43.
    trade = create(client)
    url = f"/api/options-trades/{trade['id']}/rolls"
    client.post(url, json=roll())

    body = client.post(url, json=roll(**ASSIGNED)).json()

    assert body["rolls"][1]["net"] == -2484.0  # shares bought at 205, sold at 122.28
    assert body["total_rolls_credit"] == -2384.0
    assert body["total_fees"] == pytest.approx(3.43)
    assert body["total_pl"] == pytest.approx(720 - 2384 - 3506 - 3.43)
    listed = client.get("/api/options-trades").json()["option_trades"][0]
    assert listed["rolls"] == body["rolls"]


def test_hand_entered_roll_credit_still_counts(client):
    trade = create(client, rolls_credit=50.0)

    body = client.post(f"/api/options-trades/{trade['id']}/rolls", json=roll()).json()

    assert body["rolls_credit"] == 50.0
    assert body["total_rolls_credit"] == 150.0


def test_undoing_the_latest_roll_restores_the_trade(client):
    trade = create(client)
    url = f"/api/options-trades/{trade['id']}/rolls"
    first = client.post(url, json=roll()).json()["rolls"][0]
    second = client.post(url, json=roll(**ASSIGNED)).json()["rolls"][1]

    assert client.delete(f"{url}/{first['id']}").status_code == 409

    body = client.delete(f"{url}/{second['id']}").json()
    assert (body["strike"], body["entry_price"]) == (205, 57.5)
    assert len(body["rolls"]) == 1


def test_editing_a_rolled_trade_keeps_its_rolls(client):
    trade = create(client)
    rolled = client.post(f"/api/options-trades/{trade['id']}/rolls", json=roll()).json()

    edit = {**rolled, "status": "closed", "close_price": 1.0, "close_date": LATER}
    body = client.put(f"/api/options-trades/{trade['id']}", json=edit).json()

    assert body["total_rolls_credit"] == 100.0
    assert body["total_pl"] == pytest.approx(720 + 100 - 100 - 2.01)


def test_deleting_a_trade_deletes_its_rolls(client):
    trade = create(client)
    client.post(f"/api/options-trades/{trade['id']}/rolls", json=roll())

    client.delete(f"/api/options-trades/{trade['id']}")

    assert get_option_rolls() == []


@pytest.mark.parametrize(
    "overrides",
    [
        {"buyback_price": None},
        {"assigned": True},
        {"new_premium": 0},
        {"new_expiration": "2000-01-01"},
        {"roll_date": "2000-01-01"},
    ],
)
def test_invalid_roll_is_rejected(client, overrides):
    trade = create(client)

    response = client.post(f"/api/options-trades/{trade['id']}/rolls", json=roll(**overrides))

    assert response.status_code == 422
    assert get_option_rolls() == []


@pytest.mark.parametrize("overrides", [{"status": "expired"}, {"direction": "long"}])
def test_only_an_open_sold_option_can_be_rolled(client, overrides):
    trade = create(client, **overrides)

    response = client.post(f"/api/options-trades/{trade['id']}/rolls", json=roll())

    assert response.status_code == 409


def test_a_call_cannot_be_rolled_as_assigned(client):
    trade = create(client, option_type="call")

    response = client.post(f"/api/options-trades/{trade['id']}/rolls", json=roll(**ASSIGNED))

    assert response.status_code == 422


def test_cash_movements_are_dated_and_separate_premium_from_shares(client):
    trade = create(client)
    client.post(f"/api/options-trades/{trade['id']}/rolls", json=roll(**ASSIGNED))

    row = get_option_trade(trade["id"])
    assert row is not None
    movements = cash_movements(row, get_option_rolls(trade["id"]))

    today = market_today().isoformat()
    assert [(m.date, m.kind, m.amount, m.fees) for m in movements] == [
        (today, "open", 720.0, 0.69),
        (today, "shares", -8272.0, 0.0),
        (today, "sale", 5788.0, 1.42),
    ]


def test_roll_updates_buying_power_and_undo_restores_it(client):
    trade = client.post("/api/options-trades", json=valid_trade(buying_power=10000)).json()
    url = f"/api/options-trades/{trade['id']}/rolls"

    rolled = client.post(url, json=roll(buying_power=9500)).json()
    assert rolled["buying_power"] == 9500

    undone = client.delete(f"{url}/{rolled['rolls'][0]['id']}").json()
    assert undone["buying_power"] == 10000


def test_roll_without_buying_power_leaves_it_alone(client):
    trade = client.post("/api/options-trades", json=valid_trade(buying_power=10000)).json()
    url = f"/api/options-trades/{trade['id']}/rolls"

    rolled = client.post(url, json=roll()).json()

    assert rolled["buying_power"] == 10000
