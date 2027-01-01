from typing import Annotated

from fastapi import APIRouter, Path

from backend.db import get_holdings, get_option_trades
from backend.events import get_events
from backend.flags import market_today
from backend.schemas import TICKER_PATTERN, EventsResponse, TickerEventsOut

router = APIRouter(prefix="/api/events", tags=["events"])


@router.get("", response_model=EventsResponse)
def read_events() -> EventsResponse:
    """Next dates for every ticker held or with an open option. Past dates are left out."""
    tickers = {h.ticker.upper() for h in get_holdings()}
    tickers |= {t.ticker.upper() for t in get_option_trades() if t.status == "open"}
    return EventsResponse(events=_upcoming(sorted(tickers)))


@router.get("/{ticker}", response_model=TickerEventsOut)
def read_ticker_events(
    ticker: Annotated[str, Path(pattern=TICKER_PATTERN)],
) -> TickerEventsOut:
    """The same for one ticker, such as one about to be traded."""
    return _upcoming([ticker.upper()])[ticker.upper()]


def _upcoming(tickers: list[str]) -> dict[str, TickerEventsOut]:
    today = market_today()

    out = {}
    for ticker, raw in get_events(tickers).items():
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
    return out
