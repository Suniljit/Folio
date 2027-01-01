from fastapi import APIRouter

from backend.db import get_holdings, get_option_trades
from backend.events import get_events
from backend.flags import market_today
from backend.schemas import EventsResponse, TickerEventsOut

router = APIRouter(prefix="/api/events", tags=["events"])


@router.get("", response_model=EventsResponse)
def read_events() -> EventsResponse:
    """Next dates for every ticker held or with an open option. Past dates are left out."""
    tickers = {h.ticker.upper() for h in get_holdings()}
    tickers |= {t.ticker.upper() for t in get_option_trades() if t.status == "open"}
    today = market_today()

    out = {}
    for ticker, raw in get_events(sorted(tickers)).items():
        earnings = min((d for d in raw.earnings if d >= today), default=None)
        ex_dividend = raw.ex_dividend
        if ex_dividend is not None and ex_dividend < today:
            ex_dividend = None
        out[ticker] = TickerEventsOut(
            earnings_date=None if earnings is None else earnings.isoformat(),
            earnings_estimated=earnings is not None and raw.earnings_estimated,
            ex_dividend_date=None if ex_dividend is None else ex_dividend.isoformat(),
            available=raw.available,
        )
    return EventsResponse(events=out)
