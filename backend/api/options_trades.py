import asyncio
import time
from datetime import date

from fastapi import APIRouter, HTTPException

from backend.db import (
    add_option_roll,
    create_option_trade,
    delete_option_trade,
    get_option_rolls,
    get_option_trade,
    get_option_trades,
    undo_option_roll,
    update_option_trade,
)
from backend.flags import extrinsic_value, market_today, needs_action
from backend.ibkr_client import (
    ChainError,
    OptionQuote,
    ensure_connected,
    fetch_option_quote,
    fetch_roll_quotes,
)
from backend.models import OptionRoll, OptionTrade
from backend.prices import fetch_prices
from backend.rolls import capital_months, roll_net, share_gain
from backend.schemas import (
    OptionRollIn,
    OptionRollOut,
    OptionTradeIn,
    OptionTradeOut,
    OptionTradesResponse,
    RollCandidate,
    RollCandidatesResponse,
)
from backend.settings import AlertSettings, load_alert_settings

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


def _leg_age_days(t: OptionTrade, rolls: list[OptionRoll], today: date) -> int | None:
    """Days since the current leg was sold or bought."""
    try:
        opened = date.fromisoformat(rolls[-1].roll_date if rolls else t.open_date)
    except ValueError:
        return None
    return (today - opened).days


def _breakeven(
    t: OptionTrade, strike: float, total_rolls_credit: float, total_fees: float
) -> float:
    """Where a sold option breaks even at expiry, counting all cash so far."""
    cushion = (t.buy_price + total_rolls_credit - total_fees) / (100 * t.contracts)
    return strike - cushion if t.option_type == "put" else strike + cushion


async def _to_out(
    t: OptionTrade, rolls: list[OptionRoll], rules: AlertSettings | None = None
) -> OptionTradeOut:
    assert t.id is not None
    today = market_today()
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

    # rolls_credit and fees on the trade are hand-entered; recorded rolls add to them.
    total_rolls_credit = round(t.rolls_credit + sum(roll_net(r) for r in rolls), 2)
    total_fees = round(t.fees + sum(r.fees for r in rolls), 2)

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
        total_pl = first_premium + total_rolls_credit + position - total_fees + share_gain(t)
        roi = total_pl / t.buying_power if t.buying_power != 0 else 0.0

    months = capital_months(t) if t.status != "open" else None
    return_per_month = None if months is None or total_pl is None else total_pl / months

    premium = t.buy_price + (total_rolls_credit if t.direction == "short" else 0)
    pct_of_premium = total_pl / premium if total_pl is not None and premium > 0 else None

    breakeven = None
    if t.direction == "short":
        breakeven = _breakeven(t, t.strike, total_rolls_credit, total_fees)

    strike_distance = None
    if quote.underlying_price is not None:
        strike_distance = (quote.underlying_price - t.strike) / t.strike

    extrinsic = premium_left = premium_left_per_month = None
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
            leg_age_days=_leg_age_days(t, rolls, today),
            rules=rules or load_alert_settings(),
        )
        # What a seller still earns by holding: the time value, not any amount past the strike.
        if t.direction == "short" and remaining_dte >= 0 and extrinsic is not None:
            premium_left = round(extrinsic * 100 * t.contracts, 2)
            if t.buying_power > 0:
                months = max(remaining_dte, 1) / 30
                premium_left_per_month = premium_left / t.buying_power / months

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
        share_sale_price=t.share_sale_price,
        notes=t.notes,
        entry_delta=t.entry_delta,
        entry_value=entry_value,
        remaining_dte=remaining_dte,
        current_price=current_price,
        pl_open=pl_open,
        pct_pl=pct_pl,
        total_pl=total_pl,
        roi=roi,
        return_per_month=return_per_month,
        underlying_price=quote.underlying_price,
        delta=quote.delta,
        theta=quote.theta,
        extrinsic_value=extrinsic,
        premium_left=premium_left,
        premium_left_per_month=premium_left_per_month,
        flags=flags,
        rolls=[OptionRollOut(**r.model_dump(), net=roll_net(r)) for r in rolls],
        total_rolls_credit=total_rolls_credit,
        total_fees=total_fees,
        pct_of_premium=pct_of_premium,
        breakeven=breakeven,
        strike_distance=strike_distance,
    )


async def _build_response(trades: list[OptionTrade]) -> OptionTradesResponse:
    ibkr_connected = await ensure_connected()
    rolls_by_trade: dict[int, list[OptionRoll]] = {}
    for roll in get_option_rolls():
        rolls_by_trade.setdefault(roll.trade_id, []).append(roll)
    rules = load_alert_settings()
    rows = [await _to_out(t, rolls_by_trade.get(t.id or 0, []), rules) for t in trades]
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
        share_sale_price=payload.share_sale_price,
        notes=payload.notes,
        entry_delta=payload.entry_delta,
    )


async def _delta_now(t: OptionTrade) -> float | None:
    """The delta to record for a trade being added on the day it was made."""
    # Ahead of New York, the local date of a fill can already be the next day.
    days = (date.fromisoformat(t.open_date) - market_today()).days
    if t.status != "open" or days not in (0, 1):
        return None
    quote = await _cached_option_quote(t.ticker, t.expiration_date, t.strike, t.option_type)
    return None if quote.delta is None else round(min(abs(quote.delta), 1.0), 4)


@router.get("", response_model=OptionTradesResponse)
async def read_option_trades() -> OptionTradesResponse:
    return await _build_response(get_option_trades())


@router.post("", response_model=OptionTradeOut, status_code=201)
async def create_option_trade_endpoint(payload: OptionTradeIn) -> OptionTradeOut:
    trade = _to_model(payload)
    if trade.entry_delta is None:
        trade.entry_delta = await _delta_now(trade)
    row = create_option_trade(trade)
    _price_cache.clear()
    return await _to_out(row, get_option_rolls(row.id))


@router.put("/{trade_id}", response_model=OptionTradeOut)
async def update_option_trade_endpoint(trade_id: int, payload: OptionTradeIn) -> OptionTradeOut:
    row = update_option_trade(trade_id, _to_model(payload))
    if row is None:
        raise HTTPException(status_code=404, detail="Option trade not found")
    _price_cache.clear()
    return await _to_out(row, get_option_rolls(row.id))


@router.delete("/{trade_id}", status_code=204)
async def delete_option_trade_endpoint(trade_id: int) -> None:
    if not delete_option_trade(trade_id):
        raise HTTPException(status_code=404, detail="Option trade not found")
    _price_cache.clear()


def _open_trade(trade_id: int) -> OptionTrade:
    trade = get_option_trade(trade_id)
    if trade is None:
        raise HTTPException(status_code=404, detail="Option trade not found")
    if trade.status != "open":
        raise HTTPException(status_code=409, detail="Only an open trade can be rolled")
    return trade


def _invalid(field: str, message: str) -> HTTPException:
    # Same shape as Pydantic's 422s, so the form can show it beside the field.
    return HTTPException(status_code=422, detail=[{"loc": ["body", field], "msg": message}])


@router.get("/{trade_id}/roll-candidates", response_model=RollCandidatesResponse)
async def read_roll_candidates(trade_id: int) -> RollCandidatesResponse:
    """Later strikes for a sold option, with what each would bring in. Saves nothing."""
    trade = _open_trade(trade_id)
    if trade.direction != "short":
        raise HTTPException(status_code=409, detail="Only a sold option can be rolled")
    today = market_today()
    if date.fromisoformat(trade.expiration_date) < today:
        raise HTTPException(status_code=409, detail="This option has already expired.")
    try:
        quotes = await fetch_roll_quotes(
            trade.ticker, trade.expiration_date, trade.strike, trade.option_type, today
        )
    except ChainError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    buyback = quotes.current.price
    if buyback is None:
        raise HTTPException(
            status_code=503, detail="TWS has no price for the option you hold right now."
        )

    rolls = get_option_rolls(trade_id)
    credit = trade.rolls_credit + sum(roll_net(r) for r in rolls)
    fees = trade.fees + sum(r.fees for r in rolls)
    candidates = []
    for expiration, strike, quote in quotes.candidates:
        if quote.price is None:
            continue
        net = round((quote.price - buyback) * 100 * trade.contracts, 2)
        candidates.append(
            RollCandidate(
                expiration_date=expiration,
                strike=strike,
                premium=quote.price,
                live=quote.live,
                delta=quote.delta,
                net_credit=net,
                breakeven=_breakeven(trade, strike, credit + net, fees),
                days_later=(
                    date.fromisoformat(expiration) - date.fromisoformat(trade.expiration_date)
                ).days,
            )
        )
    return RollCandidatesResponse(
        buyback_price=buyback, buyback_live=quotes.current.live, candidates=candidates
    )


@router.post("/{trade_id}/rolls", response_model=OptionTradeOut, status_code=201)
async def create_option_roll_endpoint(trade_id: int, payload: OptionRollIn) -> OptionTradeOut:
    trade = _open_trade(trade_id)
    if trade.direction != "short":
        raise HTTPException(status_code=409, detail="Only a sold option can be rolled")
    if payload.assigned and trade.option_type != "put":
        raise _invalid("assigned", "Only a put can be rolled after assignment")
    rolls = get_option_rolls(trade_id)
    earliest = rolls[-1].roll_date if rolls else trade.open_date
    if payload.roll_date < earliest:
        raise _invalid("roll_date", f"Roll date must not be before {earliest}")

    row = add_option_roll(
        OptionRoll(
            **payload.model_dump(),
            trade_id=trade_id,
            contracts=trade.contracts,
            old_strike=trade.strike,
            old_expiration=trade.expiration_date,
            old_premium=trade.entry_price,
        )
    )
    _price_cache.clear()
    return await _to_out(row, get_option_rolls(trade_id))


@router.delete("/{trade_id}/rolls/{roll_id}", response_model=OptionTradeOut)
async def undo_option_roll_endpoint(trade_id: int, roll_id: int) -> OptionTradeOut:
    _open_trade(trade_id)
    rolls = get_option_rolls(trade_id)
    if roll_id not in [r.id for r in rolls]:
        raise HTTPException(status_code=404, detail="Roll not found")
    if roll_id != rolls[-1].id:
        raise HTTPException(status_code=409, detail="Only the latest roll can be undone")
    row = undo_option_roll(roll_id)
    _price_cache.clear()
    return await _to_out(row, get_option_rolls(trade_id))
