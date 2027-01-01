from fastapi import APIRouter

from backend.api.holdings import read_holdings
from backend.db import get_option_trades
from backend.schemas import ExposureResponse, TickerExposure

router = APIRouter(prefix="/api/insights", tags=["insights"])


@router.get("/exposure", response_model=ExposureResponse)
def read_exposure() -> ExposureResponse:
    """Money committed per ticker across shares and open option trades.

    Exposure is what the shares are worth now plus what open short puts would
    cost if assigned. Calls and long options add buying power only.
    """
    shares: dict[str, float] = {}
    unpriced: set[str] = set()
    put_obligation: dict[str, float] = {}
    buying_power: dict[str, float] = {}

    for h in read_holdings().holdings:
        ticker = h.ticker.upper()
        if h.market_value is None:
            unpriced.add(ticker)
        shares[ticker] = shares.get(ticker, 0.0) + (h.market_value or 0.0)

    for t in get_option_trades():
        if t.status != "open":
            continue
        ticker = t.ticker.upper()
        buying_power[ticker] = buying_power.get(ticker, 0.0) + t.buying_power
        if t.option_type == "put" and t.direction == "short":
            put_obligation[ticker] = put_obligation.get(ticker, 0.0) + t.strike * 100 * t.contracts

    exposure: dict[str, float | None] = {}
    for ticker in {*shares, *buying_power}:
        exposure[ticker] = (
            None
            if ticker in unpriced
            else shares.get(ticker, 0.0) + put_obligation.get(ticker, 0.0)
        )
    total = sum(v for v in exposure.values() if v is not None)

    rows = []
    for ticker, value in exposure.items():
        rows.append(
            TickerExposure(
                ticker=ticker,
                shares_value=None if ticker in unpriced else shares.get(ticker, 0.0),
                put_obligation=put_obligation.get(ticker, 0.0),
                buying_power=buying_power.get(ticker, 0.0),
                exposure=value,
                share_of_total=None if value is None or total == 0 else value / total,
            )
        )
    # Largest first; tickers with no share price go last.
    rows.sort(key=lambda r: (r.exposure is None, -(r.exposure or 0.0), r.ticker))

    return ExposureResponse(
        tickers=rows,
        total_exposure=total,
        total_put_obligation=sum(put_obligation.values()),
        total_buying_power=sum(buying_power.values()),
        unpriced_tickers=sorted(unpriced),
    )
