"""Compare IBKR's shares with Folio's: current holdings, and purchases and sales."""

import re
from dataclasses import dataclass

from backend.ibkr_flex import Execution, Position
from backend.models import Holding, StockTransaction
from backend.schemas import TICKER_PATTERN

_TICKER = re.compile(TICKER_PATTERN)
_NOTES = {"A": "Assigned", "Ex": "Exercised"}


@dataclass
class HoldingChange:
    ticker: str
    action: str  # see schemas.HoldingCandidate
    existing: Holding | None = None
    position: Position | None = None


def holding_changes(
    positions: list[Position], holdings: list[Holding]
) -> tuple[list[HoldingChange], list[str]]:
    warnings, skipped, held = [], set(), {}
    for p in positions:
        if p.currency != "USD" or p.quantity < 0 or not _TICKER.match(p.ticker):
            skipped.add(p.ticker)
        else:
            held[p.ticker] = p
    if skipped:
        warnings.append(
            "Left out shares Folio cannot hold (not USD, sold short, or an unusual "
            f"ticker): {', '.join(sorted(skipped))}."
        )

    mine: dict[str, list[Holding]] = {}
    for h in holdings:
        mine.setdefault(h.ticker.upper(), []).append(h)

    changes = []
    for ticker in sorted(held.keys() | (mine.keys() - skipped)):
        position, rows = held.get(ticker), mine.get(ticker, [])
        existing = rows[0] if rows else None
        if len(rows) > 1:
            action = "review"
        elif position is None:
            action = "remove"
        elif existing is None:
            action = "new"
        else:
            cost = existing.avg_price * existing.shares_owned + existing.fees
            same = (
                abs(existing.shares_owned - position.quantity) < 1e-6
                and abs(cost - position.cost_price * position.quantity) < 0.01
            )
            action = "unchanged" if same else "update"
        changes.append(HoldingChange(ticker, action, existing, position))
    return changes, warnings


def to_holding(change: HoldingChange) -> Holding:
    """The row to save. IBKR's cost already includes commissions, so fees are 0."""
    position, existing = change.position, change.existing
    assert position is not None
    return Holding(
        id=existing.id if existing else None,
        company_name=existing.company_name if existing else position.name or position.ticker,
        ticker=position.ticker,
        shares_owned=position.quantity,
        avg_price=round(position.cost_price, 4),
        fees=0.0,
    )


def new_transactions(
    executions: list[Execution], recorded: list[StockTransaction]
) -> list[tuple[StockTransaction, bool]]:
    """Purchases and sales not yet in the history, each with whether it may
    already be there as a typed entry."""
    known = {r.execution_id for r in recorded if r.execution_id}
    typed = {(r.ticker, r.date, r.side) for r in recorded if not r.execution_id}
    result = []
    for e in sorted(executions, key=lambda e: (e.date, e.time, e.id), reverse=True):
        if e.asset != "STK" or e.id in known:
            continue
        if e.currency != "USD" or not _TICKER.match(e.ticker):
            continue
        row = StockTransaction(
            ticker=e.ticker,
            date=e.date,
            side="buy" if e.buy else "sell",
            shares=e.quantity,
            price=e.price,
            fees=round(max(e.commission, 0.0), 4),
            note=next((note for code, note in _NOTES.items() if code in e.codes), ""),
            execution_id=e.id,
        )
        result.append((row, (row.ticker, row.date, row.side) in typed))
    return result
