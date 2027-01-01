import time

from fastapi import APIRouter, HTTPException

from backend.db import create_holding, delete_holding, get_holdings, update_holding
from backend.models import Holding
from backend.prices import fetch_prices
from backend.schemas import HoldingIn, HoldingOut, HoldingsResponse, Totals

router = APIRouter(prefix="/api/holdings", tags=["holdings"])

_PRICE_CACHE_TTL = 30
_price_cache: dict[tuple[str, ...], tuple[float, dict[str, float | None]]] = {}


def _cached_prices(tickers: list[str]) -> dict[str, float | None]:
    key = tuple(sorted(tickers))
    now = time.monotonic()
    cached = _price_cache.get(key)
    if cached is not None and now - cached[0] < _PRICE_CACHE_TTL:
        return cached[1]
    prices = fetch_prices(list(key))
    _price_cache[key] = (now, prices)
    return prices


def _to_out(h: Holding, current_price: float | None) -> HoldingOut:
    assert h.id is not None
    total_cost = h.avg_price * h.shares_owned + h.fees
    market_value = None if current_price is None else h.shares_owned * current_price
    unrealized_pl = None if market_value is None else market_value - total_cost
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
    )


def _build_response(holdings: list[Holding]) -> HoldingsResponse:
    tickers = list({h.ticker.upper() for h in holdings})
    prices = _cached_prices(tickers)

    rows = [_to_out(h, prices.get(h.ticker.upper())) for h in holdings]
    priced = [r for r in rows if r.market_value is not None]
    market_value = sum(r.market_value or 0.0 for r in priced)
    unrealized_pl = sum(r.unrealized_pl or 0.0 for r in priced)
    nothing_priced = bool(rows) and not priced

    return HoldingsResponse(
        holdings=rows,
        totals=Totals(
            market_value=None if nothing_priced else market_value,
            total_cost=sum(r.total_cost for r in rows),
            unrealized_pl=None if nothing_priced else unrealized_pl,
            unpriced_count=len(rows) - len(priced),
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
    prices = _cached_prices([row.ticker.upper()])
    return _to_out(row, prices.get(row.ticker.upper()))


@router.put("/{holding_id}", response_model=HoldingOut)
def update_holding_endpoint(holding_id: int, payload: HoldingIn) -> HoldingOut:
    row = update_holding(holding_id, _to_model(payload))
    if row is None:
        raise HTTPException(status_code=404, detail="Holding not found")
    _price_cache.clear()
    prices = _cached_prices([row.ticker.upper()])
    return _to_out(row, prices.get(row.ticker.upper()))


@router.delete("/{holding_id}", status_code=204)
def delete_holding_endpoint(holding_id: int) -> None:
    if not delete_holding(holding_id):
        raise HTTPException(status_code=404, detail="Holding not found")
    _price_cache.clear()
