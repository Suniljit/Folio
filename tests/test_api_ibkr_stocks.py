"""All shares and trades here are made up."""

from unittest.mock import AsyncMock, patch

import pytest

from backend.ibkr_flex import Statement, parse_positions, parse_statement
from backend.prices import Quote
from tests.test_ibkr_import import option, stock


@pytest.fixture(autouse=True)
def no_live_prices():
    with patch("backend.api.holdings.fetch_quotes", side_effect=lambda t: {s: Quote() for s in t}):
        yield


@pytest.fixture
def ready(client):
    body = {"host": "127.0.0.1", "port": 7496, "client_id": 17}
    client.put("/api/settings/ibkr", json=body | {"flex_query_id": "1", "flex_token": "abc"})
    return client


def position(symbol, quantity, cost, level="SUMMARY", currency="USD", asset="STK"):
    return (
        f'<OpenPosition assetCategory="{asset}" symbol="{symbol}" description="{symbol} INC" '
        f'currency="{currency}" position="{quantity}" costBasisPrice="{cost}" '
        f'levelOfDetail="{level}" />'
    )


def statement(positions=None, trades=()):
    held = "" if positions is None else f"<OpenPositions>{''.join(positions)}</OpenPositions>"
    xml = f"<FlexQueryResponse><Trades>{''.join(trades)}</Trades>{held}</FlexQueryResponse>"
    return Statement(parse_statement(xml), parse_positions(xml))


def preview(client, positions=None, trades=(), body=None):
    fetched = AsyncMock(return_value=statement(positions, trades))
    with patch("backend.ibkr_flex.fetch_statement", new=fetched):
        response = client.post("/api/import/ibkr/preview", json=body or {})
    assert response.status_code == 200, response.text
    return response.json()


def run(client, **body):
    response = client.post("/api/import/ibkr", json={"keys": [], "origin": "Adam"} | body)
    assert response.status_code == 200, response.text
    return response.json()


def holdings(client):
    return client.get("/api/holdings").json()["holdings"]


def history(client):
    return client.get("/api/stock-transactions").json()


def add_holding(client, ticker, shares=10, price=5.0, fees=0.0):
    body = {"company_name": f"My {ticker}", "ticker": ticker}
    client.post(
        "/api/holdings", json=body | {"shares_owned": shares, "avg_price": price, "fees": fees}
    )


def test_positions_add_up_lots_and_ignore_options():
    xml = (
        "<FlexQueryResponse><OpenPositions>"
        + position("XYZ", 10, 10, level="LOT")
        + position("XYZ", 30, 20, level="LOT")
        + position("XYZ", -1, 2, asset="OPT")
        + "</OpenPositions></FlexQueryResponse>"
    )
    [p] = parse_positions(xml) or []

    assert (p.ticker, p.quantity, p.cost_price) == ("XYZ", 40, 17.5)


def test_holdings_are_added_updated_and_removed_only_when_ticked(ready):
    add_holding(ready, "OLD", shares=10, price=5)
    add_holding(ready, "GONE")
    add_holding(ready, "KEEP", shares=4, price=25, fees=2)
    positions = [
        position("NEW", 3, 7.5),
        position("OLD", 20, 6),
        position("KEEP", 4, 25.5),  # the same total cost, fees included
        position("FOR", 1, 1, currency="EUR"),
    ]

    found = preview(ready, positions)

    assert {h["ticker"]: h["action"] for h in found["holdings"]} == {
        "GONE": "remove",
        "KEEP": "unchanged",
        "NEW": "new",
        "OLD": "update",
    }
    assert "FOR" in found["warnings"][0]
    assert run(ready, holdings=["NEW", "OLD", "KEEP"])["holdings"] == 2
    saved = {h["ticker"]: h for h in holdings(ready)}
    assert sorted(saved) == ["GONE", "KEEP", "NEW", "OLD"]
    assert (saved["OLD"]["company_name"], saved["OLD"]["total_cost"]) == ("My OLD", 120)
    assert (saved["NEW"]["company_name"], saved["NEW"]["fees"]) == ("NEW INC", 0)
    assert saved["KEEP"]["fees"] == 2

    assert run(ready, holdings=["GONE", "NEW"])["holdings"] == 1
    assert sorted(h["ticker"] for h in holdings(ready)) == ["KEEP", "NEW", "OLD"]


def test_two_rows_for_one_ticker_are_left_alone(ready):
    add_holding(ready, "XYZ")
    add_holding(ready, "XYZ")

    found = preview(ready, [position("XYZ", 100, 1)])

    assert [h["action"] for h in found["holdings"]] == ["review"]
    assert run(ready, holdings=["XYZ"])["holdings"] == 0
    assert [h["shares_owned"] for h in holdings(ready)] == [10, 10]


def test_without_open_positions_holdings_are_untouched(ready):
    add_holding(ready, "XYZ")

    found = preview(ready)

    assert found["holdings"] == []
    assert "Open Positions" in found["warnings"][0]
    assert run(ready, holdings=["XYZ"])["holdings"] == 0
    assert len(holdings(ready)) == 1


def test_purchases_and_sales_are_added_once(ready):
    rows = [stock("BUY", "20260105", 10, notes="A"), stock("SELL", "20260210", 12)]

    found = preview(ready, trades=rows)
    assert [(s["side"], s["price"]) for s in found["stock_transactions"]] == [
        ("sell", 12),
        ("buy", 10),
    ]
    assert run(ready, history=True)["history"] == 2
    assert run(ready, history=True)["history"] == 0
    assert preview(ready, trades=rows)["stock_transactions"] == []
    assert [(s["date"], s["note"], s["amount"], s["imported"]) for s in history(ready)] == [
        ("2026-02-10", "", 1199, True),
        ("2026-01-05", "Assigned", 1001, True),
    ]


def test_a_typed_entry_is_not_added_again(ready):
    typed = {"ticker": "XYZ", "date": "2026-01-05", "side": "buy", "shares": 100, "price": 10}
    assert ready.post("/api/stock-transactions", json=typed).status_code == 201

    found = preview(ready, trades=[stock("BUY", "20260105", 10)])

    assert [s["possible_duplicate"] for s in found["stock_transactions"]] == [True]
    assert run(ready, history=True)["history"] == 0
    assert len(history(ready)) == 1


def test_history_entries_can_be_edited_and_deleted(ready):
    preview(ready, trades=[stock("BUY", "20260105", 10)])
    run(ready, history=True)
    [row] = history(ready)

    edited = ready.put(f"/api/stock-transactions/{row['id']}", json=row | {"price": 11}).json()

    assert (edited["price"], edited["imported"]) == (11, True)
    assert ready.delete(f"/api/stock-transactions/{row['id']}").status_code == 204
    assert ready.delete(f"/api/stock-transactions/{row['id']}").status_code == 404
    bad = {"ticker": "XYZ", "date": "2026-01-05", "side": "hold", "shares": 0, "price": -1}
    assert ready.post("/api/stock-transactions", json=bad).status_code == 422


def test_each_new_trade_can_have_its_own_origin(ready):
    rows = [
        option("SELL", "O", "20260105", 100, "20260220", 2.5),
        option("SELL", "O", "20260105", 90, "20260220", 1.5),
    ]
    found = preview(ready, trades=rows)["trades"]
    keys = {t["strike"]: t["key"] for t in found}

    run(ready, keys=list(keys.values()), origins={keys[100]: "Bang"})

    saved = ready.get("/api/options-trades").json()["option_trades"]
    assert {t["strike"]: t["origin"] for t in saved} == {100: "Bang", 90: "Adam"}


def test_the_next_sync_reads_from_where_the_last_did(ready):
    assert preview(ready, body={"start_date": "2026-03-01"})["start_date"] == "2026-03-01"
    run(ready)
    assert preview(ready)["start_date"] == "2026-03-01"


def test_the_next_sync_reaches_back_to_open_imported_trades(ready):
    first = option("SELL", "O", "20260105", 100, "20270220", 2.5)
    [found] = preview(ready, trades=[first], body={"start_date": "2026-01-01"})["trades"]
    run(ready, keys=[found["key"]])
    preview(ready, body={"start_date": "2026-03-01"})
    run(ready)

    assert preview(ready)["start_date"] == "2026-01-05"
