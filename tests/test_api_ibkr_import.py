"""All trades here are made up."""

from unittest.mock import AsyncMock, patch

import pytest

from backend.api.ibkr_import import _to_trade
from backend.ibkr_client import OptionQuote
from backend.ibkr_flex import FlexError, Statement, parse_statement
from backend.ibkr_import import ImportedTrade, Roll
from tests.test_ibkr_import import option, stock


@pytest.fixture(autouse=True)
def no_live_prices():
    with (
        patch(
            "backend.api.options_trades.fetch_option_quote",
            new=AsyncMock(return_value=OptionQuote(price=1.0)),
        ),
        patch("backend.api.options_trades.ensure_connected", new=AsyncMock(return_value=True)),
    ):
        yield


@pytest.fixture
def ready(client):
    body = {"host": "127.0.0.1", "port": 7496, "client_id": 17}
    client.put("/api/settings/ibkr", json=body | {"flex_query_id": "1", "flex_token": "abc"})
    return client


def preview(client, *rows):
    xml = f"<FlexQueryResponse><Trades>{''.join(rows)}</Trades></FlexQueryResponse>"
    fetched = AsyncMock(return_value=Statement(parse_statement(xml), None))
    with patch("backend.ibkr_flex.fetch_statement", new=fetched):
        response = client.post("/api/import/ibkr/preview", json={"start_date": "2026-01-01"})
    assert response.status_code == 200, response.text
    return response.json()["trades"]


def run(client, candidates):
    keys = [c["key"] for c in candidates]
    result = client.post("/api/import/ibkr", json={"keys": keys, "origin": "Adam"}).json()
    return {name: result[name] for name in ("created", "updated")}


def trades(client):
    return client.get("/api/options-trades").json()["option_trades"]


def sold(qty=1):
    return option("SELL", "O", "20260105", 100, "20260220", 2.5, qty=qty)


def test_importing_twice_adds_nothing(ready):
    first = sold()
    found = preview(ready, first)

    assert run(ready, found) == {"created": 1, "updated": 0}
    assert run(ready, found) == {"created": 0, "updated": 0}
    assert [c["action"] for c in preview(ready, first)] == ["imported"]
    [t] = trades(ready)
    assert (t["origin"], t["strategy"], t["buying_power"]) == ("Adam", "CSP", 10000)


def test_a_later_roll_updates_the_trade_and_keeps_edits(ready):
    first = sold()
    run(ready, preview(ready, first))
    [before] = trades(ready)
    ready.put(f"/api/options-trades/{before['id']}", json=before | {"origin": "Bang"})

    found = preview(
        ready,
        first,
        option("BUY", "C", "20260210", 100, "20260220", 4.0),
        option("SELL", "O", "20260210", 95, "20260320", 5.0),
    )
    assert [c["action"] for c in found] == ["update"]
    assert run(ready, found) == {"created": 0, "updated": 1}

    [t] = trades(ready)
    assert (t["id"], t["origin"], t["strike"]) == (before["id"], "Bang", 95)
    assert len(t["rolls"]) == 1
    assert t["total_rolls_credit"] == 100


def test_partial_close_splits_the_imported_trade(ready):
    first = sold(qty=2)
    run(ready, preview(ready, first))

    buyback = option("BUY", "C", "20260110", 100, "20260220", 1.0)
    found = preview(ready, first, buyback)
    assert sorted((c["status"], c["action"]) for c in found) == [
        ("closed", "new"),
        ("open", "update"),
    ]
    run(ready, found)

    assert sorted((t["status"], t["contracts"]) for t in trades(ready)) == [
        ("closed", 1),
        ("open", 1),
    ]
    assert sum(t["buying_power"] for t in trades(ready)) == 20000
    assert [c["action"] for c in preview(ready, first, buyback)] == ["imported", "imported"]


def test_assigned_roll_is_saved_as_a_roll(ready):
    run(
        ready,
        preview(
            ready,
            sold(),
            option("BUY", "C", "20260220", 100, "20260220", 0, notes="A"),
            stock("SELL", "20260223", 92),
            option("SELL", "O", "20260223", 95, "20260320", 5.0),
        ),
    )

    [t] = trades(ready)
    assert t["rolls"][0]["assigned"] is True
    assert t["rolls"][0]["net"] == -300


def test_deleted_trade_can_be_imported_again(ready):
    first = sold()
    run(ready, preview(ready, first))
    ready.delete(f"/api/options-trades/{trades(ready)[0]['id']}")

    assert [c["action"] for c in preview(ready, first)] == ["new"]


def test_trade_entered_by_hand_is_flagged(ready):
    first = sold()
    run(ready, preview(ready, first))
    copy = trades(ready)[0]
    ready.delete(f"/api/options-trades/{copy['id']}")
    ready.post("/api/options-trades", json=copy)

    assert preview(ready, first)[0]["possible_duplicate"] is True


def test_preview_needs_token_and_query_id(client):
    response = client.post("/api/import/ibkr/preview", json={"start_date": "2026-01-01"})

    assert response.status_code == 409


def test_ibkr_errors_are_passed_on(ready):
    failing = AsyncMock(side_effect=FlexError("The Flex token has expired."))
    with patch("backend.ibkr_flex.fetch_statement", new=failing):
        response = ready.post("/api/import/ibkr/preview", json={"start_date": "2026-01-01"})

    assert response.status_code == 502
    assert response.json()["detail"] == "The Flex token has expired."


def test_import_stops_when_the_backup_fails(ready):
    found = preview(ready, sold())

    with patch("backend.backup.back_up", side_effect=OSError("disk full")):
        keys = [c["key"] for c in found]
        response = ready.post("/api/import/ibkr", json={"keys": keys, "origin": "Adam"})

    assert response.status_code == 503
    assert trades(ready) == []


def test_import_keeps_a_share_price_typed_by_hand(ready):
    rows = [sold(), option("BUY", "C", "20260220", 100, "20260220", 0, notes="A")]
    run(ready, preview(ready, *rows))
    [t] = trades(ready)
    assert (t["status"], t["share_sale_price"]) == ("assigned", None)
    ready.put(f"/api/options-trades/{t['id']}", json=t | {"share_sale_price": 92.0})

    # A later statement adds to what was imported, but shows no share sale.
    found = preview(ready, *rows)
    run(ready, found)

    [after] = trades(ready)
    assert after["share_sale_price"] == 92.0


def test_import_picks_up_a_later_share_sale(ready):
    rows = [sold(), option("BUY", "C", "20260220", 100, "20260220", 0, notes="A")]
    run(ready, preview(ready, *rows))

    found = preview(ready, *rows, stock("SELL", "20260223", 92))

    assert [c["action"] for c in found] == ["update"]
    assert run(ready, found) == {"created": 0, "updated": 1}
    [t] = trades(ready)
    assert t["share_sale_price"] == 92.0


def test_imported_rolled_trade_keeps_the_first_trades_buying_power():
    first = Roll(
        roll_date="2026-12-01",
        assigned=False,
        contracts=1,
        old_strike=100,
        old_expiration="2026-12-18",
        old_premium=5.0,
        buyback_price=7.0,
        share_sale_price=None,
        new_strike=90,
        new_expiration="2027-02-19",
        new_premium=8.0,
        fees=0.0,
    )
    imported = ImportedTrade(
        ticker="NVDA",
        option_type="put",
        direction="short",
        open_date="2026-11-02",
        strike=90,
        expiration_date="2027-02-19",
        entry_price=8.0,
        buy_price=500.0,
        contracts=1,
        fees=0.0,
        status="open",
        close_date="",
        close_price=None,
        execution_ids=set(),
        rolls=[first],
    )

    assert _to_trade(imported, "Sunil", None).buying_power == 10000
