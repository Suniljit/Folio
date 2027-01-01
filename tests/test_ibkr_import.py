"""All trades here are made up."""

from datetime import date
from itertools import count

import pytest

from backend.ibkr_flex import FlexError, date_chunks, parse_statement
from backend.ibkr_import import build_trades

_ids = count(1)


def option(side, action, day, strike, expiry, price, qty=1, notes="", ticker="XYZ"):
    return (
        f'<Trade assetCategory="OPT" underlyingSymbol="{ticker}" symbol="{ticker} opt" '
        f'currency="USD" buySell="{side}" openCloseIndicator="{action}" quantity="{qty}" '
        f'tradePrice="{price}" ibCommission="-1" tradeDate="{day}" putCall="P" '
        f'strike="{strike}" expiry="{expiry}" multiplier="100" notes="{notes}" '
        f'transactionID="{next(_ids)}" />'
    )


def stock(side, day, price, qty=100, notes=""):
    return (
        f'<Trade assetCategory="STK" symbol="XYZ" currency="USD" buySell="{side}" '
        f'openCloseIndicator="C" quantity="{qty}" tradePrice="{price}" ibCommission="-1" '
        f'tradeDate="{day}" notes="{notes}" transactionID="{next(_ids)}" />'
    )


def build(*rows):
    xml = f"<FlexQueryResponse><Trades>{''.join(rows)}</Trades></FlexQueryResponse>"
    return build_trades(parse_statement(xml))


def test_open_position():
    trades, warnings = build(option("SELL", "O", "20260105", 100, "20260220", 2.5, qty=-2))

    [t] = trades
    assert (t.status, t.direction, t.contracts) == ("open", "short", 2)
    assert (t.entry_price, t.buy_price, t.fees) == (2.5, 500, 1)
    assert warnings == []


def test_buyback_and_new_sale_the_same_day_is_one_rolled_trade():
    trades, _ = build(
        option("SELL", "O", "20260105", 100, "20260220", 2.5),
        option("BUY", "C", "20260210", 100, "20260220", 4.0),
        option("SELL", "O", "20260210", 95, "20260320", 5.0),
    )

    [t] = trades
    assert (t.strike, t.expiration_date, t.entry_price) == (95, "2026-03-20", 5.0)
    assert (t.buy_price, t.open_date, t.status, t.fees) == (250, "2026-01-05", "open", 1)
    [roll] = t.rolls
    assert (roll.assigned, roll.buyback_price, roll.new_premium, roll.fees) == (False, 4.0, 5.0, 2)


def test_assigned_put_rolls_into_the_next_put_when_the_shares_are_sold():
    trades, _ = build(
        option("SELL", "O", "20260105", 100, "20260220", 2.5),
        option("BUY", "C", "20260220", 100, "20260220", 0, notes="A"),
        stock("BUY", "20260220", 100, notes="A"),
        stock("SELL", "20260223", 92),
        option("SELL", "O", "20260223", 95, "20260320", 5.0),
    )

    [t] = trades
    [roll] = t.rolls
    assert (roll.assigned, roll.old_strike, roll.share_sale_price) == (True, 100, 92)
    assert roll.buyback_price is None
    assert t.status == "open"


def test_expired_and_partly_closed():
    trades, _ = build(
        option("SELL", "O", "20260105", 100, "20260220", 2.0, qty=2),
        option("BUY", "C", "20260110", 100, "20260220", 1.0),
        option("BUY", "C", "20260220", 100, "20260220", 0, notes="Ep"),
    )

    assert sorted((t.status, t.contracts, t.close_price or 0) for t in trades) == [
        ("closed", 1, 1.0),
        ("expired", 1, 0),
    ]
    assert sum(t.buy_price for t in trades) == 400


def test_close_without_an_opening_trade_is_reported():
    trades, warnings = build(option("BUY", "C", "20260210", 100, "20260220", 4.0))

    assert trades == []
    assert "before the start date" in warnings[0]


def test_query_without_trades_section():
    with pytest.raises(FlexError, match="no Trades section"):
        parse_statement("<FlexQueryResponse />")


def test_date_ranges_are_split_into_years():
    chunks = date_chunks(date(2024, 1, 1), date(2026, 6, 30))

    assert len(chunks) == 3
    assert all((b - a).days < 365 for a, b in chunks)
    assert chunks[0][0] == date(2024, 1, 1) and chunks[-1][1] == date(2026, 6, 30)


def test_assigned_put_keeps_the_share_sale_when_no_new_put_is_sold():
    trades, _ = build(
        option("SELL", "O", "20260105", 100, "20260220", 2.5),
        option("BUY", "C", "20260220", 100, "20260220", 0, notes="A"),
        stock("BUY", "20260220", 100, notes="A"),
        stock("SELL", "20260223", 92),
    )

    [t] = trades
    assert (t.status, t.share_sale_price, t.rolls) == ("assigned", 92, [])
    # The put's sale and the share sale each cost 1.
    assert t.fees == 3
