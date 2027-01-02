from concurrent.futures import ThreadPoolExecutor
from datetime import date

from fastapi import APIRouter

from backend.api.holdings import read_holdings
from backend.companies import get_company
from backend.db import get_option_rolls, get_option_trades
from backend.models import OptionRoll, OptionTrade
from backend.rolls import capital_months, cash_movements, end_date, finished_pl
from backend.schemas import (
    ExposureResponse,
    IndustryExposure,
    IndustryResponse,
    PremiumMonth,
    PremiumResponse,
    ProfitPoint,
    ResultGroup,
    ResultsResponse,
    TickerExposure,
)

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


@router.get("/industries", response_model=IndustryResponse)
def read_industries() -> IndustryResponse:
    """The per-ticker exposure added up by industry.

    Kept apart from the exposure table, which should not wait on company lookups.
    """
    exposure = read_exposure()
    symbols = [row.ticker for row in exposure.tickers]
    with ThreadPoolExecutor(max_workers=8) as pool:
        industries = dict(
            zip(symbols, pool.map(lambda s: get_company(s).industry, symbols), strict=True)
        )

    groups: dict[str, list[TickerExposure]] = {}
    for row in exposure.tickers:
        # Long options and calls add no exposure, so they would only clutter.
        if row.exposure != 0:
            groups.setdefault(industries[row.ticker], []).append(row)

    rows = []
    for industry, members in groups.items():
        values = [m.exposure for m in members if m.exposure is not None]
        value = sum(values) if values else None
        rows.append(
            IndustryExposure(
                industry=industry,
                tickers=[m.ticker for m in members],
                exposure=value,
                share_of_total=(
                    None
                    if value is None or exposure.total_exposure == 0
                    else value / exposure.total_exposure
                ),
            )
        )
    rows.sort(key=lambda r: (r.exposure is None, -(r.exposure or 0.0), r.industry))
    return IndustryResponse(industries=rows)


@router.get("/premium", response_model=PremiumResponse)
def read_premium() -> PremiumResponse:
    """Net option premium after fees, by the month the cash moved and by ticker.

    Premium is every cash movement except the gain or loss on assigned shares.
    """
    rolls_by_trade: dict[int, list[OptionRoll]] = {}
    for roll in get_option_rolls():
        rolls_by_trade.setdefault(roll.trade_id, []).append(roll)

    months: dict[str, dict[str, float]] = {}
    undated: dict[str, float] = {}
    totals: dict[str, float] = {}

    def add(bucket: dict[str, float], ticker: str, amount: float) -> None:
        bucket[ticker] = round(bucket.get(ticker, 0.0) + amount, 2)

    for t in get_option_trades():
        ticker = t.ticker.upper()
        for m in cash_movements(t, rolls_by_trade.get(t.id or 0, [])):
            if m.kind == "shares":
                continue
            amount = m.amount - m.fees
            add(months.setdefault(m.date[:7], {}), ticker, amount)
            add(totals, ticker, amount)
        if t.rolls_credit:
            add(undated, ticker, t.rolls_credit)
            add(totals, ticker, t.rolls_credit)

    return PremiumResponse(
        tickers=sorted(totals),
        months=[
            PremiumMonth(month=month, by_ticker=row, total=round(sum(row.values()), 2))
            for month, row in sorted(months.items(), reverse=True)
        ],
        undated=undated,
        undated_total=round(sum(undated.values()), 2),
        totals_by_ticker=totals,
        total=round(sum(totals.values()), 2),
    )


def _result_group(label: str, rows: list[tuple[OptionTrade, float]]) -> ResultGroup:
    # Weighted by capital and time, so a large or long trade counts for more.
    timed = [(pl, months) for t, pl in rows if (months := capital_months(t)) is not None]
    capital = sum(months for _, months in timed)
    return ResultGroup(
        label=label,
        trades=len(rows),
        wins=sum(pl > 0 for _, pl in rows),
        unsold=sum(
            (t.status, t.direction, t.option_type) == ("assigned", "short", "put")
            and t.share_sale_price is None
            for t, _ in rows
        ),
        pl=round(sum(pl for _, pl in rows), 2),
        return_per_month=sum(pl for pl, _ in timed) / capital if capital else None,
    )


def _running_profit(rows: list[tuple[OptionTrade, float]]) -> list[ProfitPoint]:
    days: dict[str, float] = {}
    for t, pl in rows:
        days[end_date(t)] = days.get(end_date(t), 0.0) + pl
    points = []
    total = 0.0
    for day, pl in sorted(days.items()):
        total += pl
        points.append(ProfitPoint(date=day, pl=round(pl, 2), total=round(total, 2)))
    return points


# Upper bound of each band of delta at entry, with its name.
_DELTA_BANDS = [(0.20, "Under 0.20"), (0.30, "0.20 to 0.29"), (0.40, "0.30 to 0.39")]
_DELTA_ORDER = [name for _, name in _DELTA_BANDS] + [
    "0.40 and over",
    "Not recorded",
    "Bought options",
]


def _delta_band(trade: OptionTrade) -> str:
    if trade.direction != "short":
        return "Bought options"
    if trade.entry_delta is None:
        return "Not recorded"
    return next((name for top, name in _DELTA_BANDS if trade.entry_delta < top), "0.40 and over")


def _average(values: list[float]) -> float | None:
    return round(sum(values) / len(values), 2) if values else None


def _days_held(trade: OptionTrade) -> int | None:
    try:
        opened = date.fromisoformat(trade.open_date)
        return (date.fromisoformat(end_date(trade)) - opened).days
    except ValueError:
        return None


@router.get("/results", response_model=ResultsResponse)
def read_results() -> ResultsResponse:
    """Profit and loss of finished trades, in the month each one finished."""
    rolls_by_trade: dict[int, list[OptionRoll]] = {}
    for roll in get_option_rolls():
        rolls_by_trade.setdefault(roll.trade_id, []).append(roll)
    rows = [
        (t, finished_pl(t, rolls_by_trade.get(t.id or 0, [])))
        for t in get_option_trades()
        if t.status != "open"
    ]

    def grouped(key) -> list[ResultGroup]:
        groups: dict[str, list[tuple[OptionTrade, float]]] = {}
        for row in rows:
            groups.setdefault(key(row[0]), []).append(row)
        return [_result_group(label, group) for label, group in groups.items()]

    return ResultsResponse(
        total=_result_group("Total", rows),
        running=_running_profit(rows),
        average_win=_average([pl for _, pl in rows if pl > 0]),
        average_loss=_average([pl for _, pl in rows if pl < 0]),
        average_days_held=_average([d for t, _ in rows if (d := _days_held(t)) is not None]),
        by_month=sorted(grouped(lambda t: end_date(t)[:7]), key=lambda g: g.label, reverse=True),
        by_ticker=sorted(grouped(lambda t: t.ticker.upper()), key=lambda g: (-g.pl, g.label)),
        by_origin=sorted(grouped(lambda t: t.origin), key=lambda g: (-g.pl, g.label)),
        by_delta=sorted(grouped(_delta_band), key=lambda g: _DELTA_ORDER.index(g.label)),
    )
