import asyncio
import time
from datetime import date

from fastapi import APIRouter, HTTPException

from backend.db import (
    create_option_trade,
    delete_option_trade,
    get_option_trades,
    update_option_trade,
)
from backend.flags import extrinsic_value, needs_action
from backend.ibkr_client import OptionQuote, ensure_connected, fetch_option_quote
from backend.models import OptionTrade
from backend.prices import fetch_prices
from backend.schemas import OptionTradeIn, OptionTradeOut, OptionTradesResponse

router = APIRouter(prefix="/api/options-trades", tags=["options-trades"])

_PRICE_CACHE_TTL = 30
_CONNECTION_FAILURE_TTL = 5
_price_cache: dict[tuple, tuple[float, OptionQuote]] = {}


async def _cached_option_quote(
    ticker: str, expiration_date: str, strike: float, option_type: str
) -> OptionQuote:
    key = (ticker, expiration_date, strike, option_type)
    now = time.monotonic()
    cached = _price_cache.get(key)
    if cached is not None:
        ttl = _PRICE_CACHE_TTL if cached[1].price is not None else _CONNECTION_FAILURE_TTL
        if now - cached[0] < ttl:
            return cached[1]
    quote = await fetch_option_quote(ticker, expiration_date, strike, option_type)
    quote = quote or OptionQuote(price=None)
    if quote.underlying_price is None:
        # Without TWS the stock price still drives the past-strike flag.
        prices = await asyncio.to_thread(fetch_prices, [ticker])
        quote.underlying_price = prices[ticker]
    _price_cache[key] = (now, quote)
    return quote


async def _to_out(t: OptionTrade) -> OptionTradeOut:
    assert t.id is not None
    today = date.today()
    entry_value = t.contracts * t.entry_price * 100
    try:
        remaining_dte = (date.fromisoformat(t.expiration_date) - today).days
    except ValueError:
        remaining_dte = 0

    # Only open trades are priced live. An expired or assigned option has no value
    # left; a closed one is worth what it was closed at.
    current_price: float | None
    quote = OptionQuote(price=None)
    if t.status == "open":
        quote = await _cached_option_quote(t.ticker, t.expiration_date, t.strike, t.option_type)
        current_price = quote.price
    elif t.status == "closed":
        current_price = t.close_price
    else:
        current_price = 0.0

    pl_open = pct_pl = total_pl = roi = None
    if current_price is not None:
        if t.direction == "short":
            pl_open = (t.entry_price - current_price) * 100 * t.contracts
        else:
            pl_open = (current_price - t.entry_price) * 100 * t.contracts
        pct_pl = pl_open / entry_value if entry_value != 0 else 0.0
        # Across rolls: cash collected (first premium, then each roll's net) against
        # what it would cost to close now. entry_price is only the latest leg.
        value = current_price * 100 * t.contracts
        position = -value if t.direction == "short" else value
        first_premium = t.buy_price if t.direction == "short" else -t.buy_price
        total_pl = first_premium + t.rolls_credit + position - t.fees
        roi = total_pl / t.buying_power if t.buying_power != 0 else 0.0

    extrinsic = None
    flags: list[str] = []
    if t.status == "open":
        extrinsic = extrinsic_value(t.option_type, t.strike, quote.underlying_price, current_price)
        flags = needs_action(
            option_type=t.option_type,
            direction=t.direction,
            strike=t.strike,
            remaining_dte=remaining_dte,
            pct_pl=pct_pl,
            underlying=quote.underlying_price,
            extrinsic=extrinsic,
        )

    return OptionTradeOut(
        id=t.id,
        origin=t.origin,
        open_date=t.open_date,
        ticker=t.ticker,
        strategy=t.strategy,
        option_type=t.option_type,
        direction=t.direction,
        expiration_date=t.expiration_date,
        buying_power=t.buying_power,
        buy_price=t.buy_price,
        fees=t.fees,
        rolls_credit=t.rolls_credit,
        last_trade_date=t.last_trade_date,
        strike=t.strike,
        entry_price=t.entry_price,
        contracts=t.contracts,
        status=t.status,
        close_date=t.close_date,
        close_price=t.close_price,
        entry_value=entry_value,
        remaining_dte=remaining_dte,
        current_price=current_price,
        pl_open=pl_open,
        pct_pl=pct_pl,
        total_pl=total_pl,
        roi=roi,
        underlying_price=quote.underlying_price,
        delta=quote.delta,
        theta=quote.theta,
        extrinsic_value=extrinsic,
        flags=flags,
    )


async def _build_response(trades: list[OptionTrade]) -> OptionTradesResponse:
    ibkr_connected = await ensure_connected()
    rows = [await _to_out(t) for t in trades]
    return OptionTradesResponse(option_trades=rows, ibkr_connected=ibkr_connected)


def _to_model(payload: OptionTradeIn) -> OptionTrade:
    return OptionTrade(
        origin=payload.origin,
        open_date=payload.open_date,
        ticker=payload.ticker,
        strategy=payload.strategy,
        option_type=payload.option_type,
        direction=payload.direction,
        expiration_date=payload.expiration_date,
        buying_power=payload.buying_power,
        buy_price=payload.buy_price,
        fees=payload.fees,
        rolls_credit=payload.rolls_credit,
        last_trade_date=payload.last_trade_date,
        strike=payload.strike,
        entry_price=payload.entry_price,
        contracts=payload.contracts,
        status=payload.status,
        close_date=payload.close_date,
        close_price=payload.close_price,
    )


@router.get("", response_model=OptionTradesResponse)
async def read_option_trades() -> OptionTradesResponse:
    return await _build_response(get_option_trades())


@router.post("", response_model=OptionTradeOut, status_code=201)
async def create_option_trade_endpoint(payload: OptionTradeIn) -> OptionTradeOut:
    row = create_option_trade(_to_model(payload))
    _price_cache.clear()
    return await _to_out(row)


@router.put("/{trade_id}", response_model=OptionTradeOut)
async def update_option_trade_endpoint(trade_id: int, payload: OptionTradeIn) -> OptionTradeOut:
    row = update_option_trade(trade_id, _to_model(payload))
    if row is None:
        raise HTTPException(status_code=404, detail="Option trade not found")
    _price_cache.clear()
    return await _to_out(row)


@router.delete("/{trade_id}", status_code=204)
async def delete_option_trade_endpoint(trade_id: int) -> None:
    if not delete_option_trade(trade_id):
        raise HTTPException(status_code=404, detail="Option trade not found")
    _price_cache.clear()
