import asyncio
from datetime import date
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from ib_async import Contract

from backend import ibkr_client


def _ticker(bid=None, ask=None, last=None, close=None):
    return SimpleNamespace(bid=bid, ask=ask, last=last, close=close, modelGreeks=None)


def test_resolve_price_prefers_bid_ask_midpoint():
    assert ibkr_client._resolve_price(_ticker(bid=1.0, ask=1.2)) == 1.1


def test_resolve_price_falls_back_to_last_when_no_bid_ask():
    assert ibkr_client._resolve_price(_ticker(last=2.5)) == 2.5


def test_resolve_price_falls_back_to_close_when_no_bid_ask_or_last():
    assert ibkr_client._resolve_price(_ticker(close=3.0)) == 3.0


def test_resolve_price_returns_none_when_nothing_valid():
    assert ibkr_client._resolve_price(_ticker()) is None


def test_fetch_option_quote_returns_none_when_not_connected():
    with patch.object(ibkr_client, "ensure_connected", new=AsyncMock(return_value=False)):
        result = asyncio.run(ibkr_client.fetch_option_quote("AAPL", "2026-01-16", 100.0, "call"))
    assert result is None


def test_fetch_option_quote_returns_none_when_contract_not_qualified():
    with (
        patch.object(ibkr_client, "ensure_connected", new=AsyncMock(return_value=True)),
        patch.object(ibkr_client._ib, "qualifyContractsAsync", new=AsyncMock(return_value=[])),
    ):
        result = asyncio.run(ibkr_client.fetch_option_quote("AAPL", "2026-01-16", 100.0, "call"))
    assert result is None


def test_fetch_option_quote_returns_midpoint_for_qualified_contract():
    with (
        patch.object(ibkr_client, "ensure_connected", new=AsyncMock(return_value=True)),
        patch.object(
            ibkr_client._ib, "qualifyContractsAsync", new=AsyncMock(return_value=[Contract()])
        ),
        patch.object(
            ibkr_client._ib,
            "reqTickersAsync",
            new=AsyncMock(return_value=[_ticker(bid=1.0, ask=1.5)]),
        ),
    ):
        result = asyncio.run(ibkr_client.fetch_option_quote("AAPL", "2026-01-16", 100.0, "call"))
    assert result == ibkr_client.OptionQuote(price=1.25, live=True)


def test_to_quote_reads_model_greeks():
    ticker = _ticker(bid=1.0, ask=1.5)
    ticker.modelGreeks = SimpleNamespace(delta=-0.3, theta=-2, undPrice=105.0)

    quote = ibkr_client._to_quote(ticker)

    assert quote == ibkr_client.OptionQuote(
        price=1.25, delta=-0.3, underlying_price=105.0, live=True
    )


def test_fetch_roll_quotes_asks_for_later_expiries_and_safer_strikes():
    chain = SimpleNamespace(
        exchange="SMART", tradingClass="AAPL", expirations=["20270115", "20270122", "20270219"]
    )
    # An adjusted contract's chain must be ignored.
    adjusted = SimpleNamespace(exchange="SMART", tradingClass="AAPL1", expirations=["20270129"])

    async def qualify(contract):
        contract.conId = 1
        return [contract]

    async def details(partial):
        return [
            SimpleNamespace(
                contract=Contract(
                    strike=strike,
                    tradingClass="AAPL",
                    lastTradeDateOrContractMonth=partial.lastTradeDateOrContractMonth,
                )
            )
            for strike in (90.0, 95.0, 100.0, 105.0)
        ]

    async def tickers(*contracts):
        return [_ticker(bid=1.0, ask=1.5) for _ in contracts]

    with (
        patch.object(ibkr_client, "ensure_connected", new=AsyncMock(return_value=True)),
        patch.object(ibkr_client._ib, "qualifyContractsAsync", new=qualify),
        patch.object(
            ibkr_client._ib,
            "reqSecDefOptParamsAsync",
            new=AsyncMock(return_value=[chain, adjusted]),
        ),
        patch.object(ibkr_client._ib, "reqContractDetailsAsync", new=details),
        patch.object(ibkr_client._ib, "reqTickersAsync", new=tickers),
    ):
        quotes = asyncio.run(
            ibkr_client.fetch_roll_quotes("AAPL", "2027-01-08", 100.0, "put", date(2027, 1, 2))
        )

    assert quotes.current.price == 1.25
    assert [(expiry, strike) for expiry, strike, _ in quotes.candidates] == [
        (expiry, strike)
        for expiry in ("2027-01-15", "2027-01-22", "2027-02-19")
        for strike in (100.0, 95.0, 90.0)
    ]
