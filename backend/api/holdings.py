import time

from fastapi import APIRouter, HTTPException

from backend.db import create_holding, delete_holding, get_holdings, update_holding
from backend.models import Holding
from backend.prices import Quote, fetch_quotes
from backend.schemas import HoldingIn, HoldingOut, HoldingsResponse, Totals

router = APIRouter(prefix="/api/holdings", tags=["holdings"])

_PRICE_CACHE_TTL = 30
_price_cache: dict[tuple[str, ...], tuple[float, dict[str, Quote]]] = {}


def _cached_quotes(tickers: list[str]) -> dict[str, Quote]:
    key = tuple(sorted(tickers))
    now = time.monotonic()
    cached = _price_cache.get(key)
    if cached is not None and now - cached[0] < _PRICE_CACHE_TTL:
        return cached[1]
    quotes = fetch_quotes(list(key))
    _price_cache[key] = (now, quotes)
    return quotes


def _to_out(h: Holding, quote: Quote) -> HoldingOut:
    assert h.id is not None
    current_price = quote.price
    total_cost = h.avg_price * h.shares_owned + h.fees
    market_value = None if current_price is None else h.shares_owned * current_price
    unrealized_pl = None if market_value is None else market_value - total_cost
    previous = quote.previous_close
    day_change = None if current_price is None or previous is None else current_price - previous
    return HoldingOut(
        id=h.id,
        company_name=h.company_name,
        ticker=h.ticker,
        shares_owned=h.shares_owned,
        avg_price=h.avg_price,
        fees=h.fees,
        current_price=current_price,
        total_cost=total_cost,
        market_value=market_value,
        unrealized_pl=unrealized_pl,
        unrealized_pct=(
            unrealized_pl / total_cost if unrealized_pl is not None and total_cost > 0 else None
        ),
        day_change=day_change,
        day_change_pct=None if day_change is None or previous is None else day_change / previous,
        day_value_change=None if day_change is None else day_change * h.shares_owned,
    )


def _build_response(holdings: list[Holding]) -> HoldingsResponse:
    tickers = list({h.ticker.upper() for h in holdings})
    quotes = _cached_quotes(tickers)

    rows = [_to_out(h, quotes.get(h.ticker.upper(), Quote())) for h in holdings]
    priced = [r for r in rows if r.market_value is not None]
    market_value = sum(r.market_value or 0.0 for r in priced)
    unrealized_pl = sum(r.unrealized_pl or 0.0 for r in priced)
    nothing_priced = bool(rows) and not priced

    moved = [r for r in rows if r.day_value_change is not None]
    day_change = sum(r.day_value_change or 0.0 for r in moved)
    # What those holdings were worth at the previous close.
    previous_value = sum((r.market_value or 0.0) - (r.day_value_change or 0.0) for r in moved)
    nothing_moved = bool(rows) and not moved

    return HoldingsResponse(
        holdings=rows,
        totals=Totals(
            market_value=None if nothing_priced else market_value,
            total_cost=sum(r.total_cost for r in rows),
            unrealized_pl=None if nothing_priced else unrealized_pl,
            unpriced_count=len(rows) - len(priced),
            day_change=None if nothing_moved else day_change,
            day_change_pct=day_change / previous_value if previous_value > 0 else None,
            day_unknown_count=len(rows) - len(moved),
        ),
    )


def _to_model(payload: HoldingIn) -> Holding:
    return Holding(
        company_name=payload.company_name,
        ticker=payload.ticker,
        shares_owned=payload.shares_owned,
        avg_price=payload.avg_price,
        fees=payload.fees,
    )


@router.get("", response_model=HoldingsResponse)
def read_holdings() -> HoldingsResponse:
    return _build_response(get_holdings())


@router.post("", response_model=HoldingOut, status_code=201)
def create_holding_endpoint(payload: HoldingIn) -> HoldingOut:
    row = create_holding(_to_model(payload))
    _price_cache.clear()
    quotes = _cached_quotes([row.ticker.upper()])
    return _to_out(row, quotes.get(row.ticker.upper(), Quote()))


@router.put("/{holding_id}", response_model=HoldingOut)
def update_holding_endpoint(holding_id: int, payload: HoldingIn) -> HoldingOut:
    row = update_holding(holding_id, _to_model(payload))
    if row is None:
        raise HTTPException(status_code=404, detail="Holding not found")
    _price_cache.clear()
    quotes = _cached_quotes([row.ticker.upper()])
    return _to_out(row, quotes.get(row.ticker.upper(), Quote()))


@router.delete("/{holding_id}", status_code=204)
def delete_holding_endpoint(holding_id: int) -> None:
    if not delete_holding(holding_id):
        raise HTTPException(status_code=404, detail="Holding not found")
    _price_cache.clear()
