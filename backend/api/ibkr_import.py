"""Import trades and shares from IBKR: preview what was fetched, then save the chosen ones."""

import hashlib
import sqlite3
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException

from backend import backup, db, ibkr_flex, settings
from backend.api import holdings as holdings_api
from backend.api import options_trades
from backend.ibkr_import import ImportedTrade, build_trades
from backend.ibkr_stocks import holding_changes, new_transactions, to_holding
from backend.models import OptionRoll, OptionTrade
from backend.schemas import (
    HoldingCandidate,
    ImportCandidate,
    ImportIn,
    ImportOut,
    ImportPreview,
    ImportPreviewIn,
    StockCandidate,
)

router = APIRouter(prefix="/api/import/ibkr", tags=["import"])

# The last preview, so that what gets saved is exactly what was shown.
_preview: dict[str, ImportedTrade] = {}
_statement: ibkr_flex.Statement | None = None
_start = ""

_STRATEGIES = {
    ("short", "put"): "CSP",
    ("short", "call"): "Covered Call",
    ("long", "put"): "Long Put",
    ("long", "call"): "Long Call",
}


def _key(trade: ImportedTrade) -> str:
    text = f"{sorted(trade.execution_ids)} {trade.contracts} {trade.status}"
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def _match(candidates: list[ImportedTrade]) -> dict[str, tuple[str, int | None]]:
    """What to do with each candidate: "new", "update", "imported" or "review"."""
    recorded = db.get_ibkr_imports()
    contracts = {t.id: t.contracts for t in db.get_option_trades()}
    result: dict[str, tuple[str, int | None]] = {}
    claimed: set[int] = set()

    def claim(trade: ImportedTrade, action: str, trade_id: int) -> None:
        claimed.add(trade_id)
        result[_key(trade)] = (action, trade_id)

    # Open positions first: after a partial close they keep the existing trade.
    ordered = sorted(candidates, key=lambda c: c.status != "open")
    for c in ordered:
        for trade_id, ids in recorded.items():
            if trade_id not in claimed and ids == c.execution_ids:
                same = contracts.get(trade_id) == c.contracts
                claim(c, "imported" if same else "update", trade_id)
                break
    for c in ordered:
        if _key(c) in result:
            continue
        grown = [i for i, ids in recorded.items() if i not in claimed and ids < c.execution_ids]
        covering = [i for i, ids in recorded.items() if i not in claimed and c.execution_ids < ids]
        if len(grown) == 1:
            claim(c, "update", grown[0])
        elif covering:
            claim(c, "imported", covering[0])
    known = set().union(*recorded.values())
    for c in ordered:
        if _key(c) in result:
            continue
        overlap = c.execution_ids & known
        # A part split off a position already imported shares its opening executions.
        split = c.execution_ids - known and all(
            recorded[i] <= c.execution_ids or overlap <= recorded[i] for i in claimed
        )
        result[_key(c)] = ("new" if not overlap or split else "review", None)
    return result


def _looks_entered_by_hand(c: ImportedTrade, existing: list[OptionTrade]) -> bool:
    legs = {(c.strike, c.expiration_date)}
    for roll in c.rolls:
        legs.add((roll.old_strike, roll.old_expiration))
    return any(
        (t.ticker, t.option_type, t.direction) == (c.ticker, c.option_type, c.direction)
        and (t.strike, t.expiration_date) in legs
        and t.contracts == c.contracts
        for t in existing
    )


def _default_start(today: date) -> date:
    """Where the last import read from, and no later than the opening of any
    imported trade that can still change."""
    stored = settings.load_import_start()
    start = date.fromisoformat(stored) if stored else date(today.year - 1, 1, 1)
    imported = db.get_ibkr_imports()
    for t in db.get_option_trades():
        unfinished = t.status == "open" or (t.status == "assigned" and t.share_sale_price is None)
        if t.id in imported and unfinished and t.open_date:
            start = min(start, date.fromisoformat(t.open_date))
    return max(start, date(today.year - 4, 1, 1))


def _holding_candidates(
    positions: list[ibkr_flex.Position],
) -> tuple[list[HoldingCandidate], list[str]]:
    changes, warnings = holding_changes(positions, db.get_holdings())
    return [
        HoldingCandidate(
            ticker=c.ticker,
            action=c.action,
            shares=c.position.quantity if c.position else None,
            avg_price=round(c.position.cost_price, 4) if c.position else None,
            current_shares=c.existing.shares_owned if c.existing else None,
            current_avg_price=c.existing.avg_price if c.existing else None,
        )
        for c in changes
    ], warnings


@router.post("/preview", response_model=ImportPreview)
async def preview_import(payload: ImportPreviewIn) -> ImportPreview:
    config = settings.load_ibkr_settings()
    try:
        token = settings.get_flex_token()
    except settings.SecureStorageError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    if not token or not config.flex_query_id:
        raise HTTPException(status_code=409, detail="Save your Flex token and query ID first.")

    global _statement, _start
    # Flex statements are a day behind.
    today = datetime.now(ZoneInfo("America/New_York")).date()
    end = today - timedelta(days=1)
    start = date.fromisoformat(payload.start_date) if payload.start_date else _default_start(today)
    if start > end:
        raise HTTPException(status_code=409, detail="IBKR only has trades up to yesterday.")
    try:
        statement = await ibkr_flex.fetch_statement(token, config.flex_query_id, start, end)
        trades, warnings = build_trades(statement.executions)
    except ibkr_flex.FlexError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    actions = _match(trades)
    imported_ids = set(db.get_ibkr_imports())
    by_hand = [t for t in db.get_option_trades() if t.id not in imported_ids]
    _preview.clear()
    candidates = []
    for trade in trades:
        key = _key(trade)
        _preview[key] = trade
        action, _ = actions[key]
        candidates.append(
            ImportCandidate(
                key=key,
                action=action,
                possible_duplicate=action == "new" and _looks_entered_by_hand(trade, by_hand),
                ticker=trade.ticker,
                option_type=trade.option_type,
                direction=trade.direction,
                strike=trade.strike,
                expiration_date=trade.expiration_date,
                open_date=trade.open_date,
                contracts=trade.contracts,
                buy_price=trade.buy_price,
                status=trade.status,
                roll_count=len(trade.rolls),
            )
        )
    _statement, _start = statement, start.isoformat()

    holdings: list[HoldingCandidate] = []
    if statement.positions is None:
        warnings.append(
            "Add the Open Positions section to your Flex query to import the shares you hold."
        )
    else:
        holdings, holding_warnings = _holding_candidates(statement.positions)
        warnings += holding_warnings

    return ImportPreview(
        trades=candidates,
        holdings=holdings,
        stock_transactions=[
            StockCandidate(**row.model_dump(), possible_duplicate=duplicate)
            for row, duplicate in new_transactions(
                statement.executions, db.get_stock_transactions()
            )
        ],
        warnings=warnings,
        start_date=start.isoformat(),
        end_date=end.isoformat(),
    )


def _to_trade(c: ImportedTrade, origin: str, existing: OptionTrade | None) -> OptionTrade:
    # IBKR knows nothing of origin, strategy or buying power: keep what is already
    # there, otherwise assume a cash-secured amount that can be edited. Rolls leave
    # buying power at the first trade's, so that return on it stays comparable.
    if existing:
        origin, strategy = existing.origin, existing.strategy
        buying_power = existing.buying_power * c.contracts / existing.contracts
    else:
        strategy = _STRATEGIES[(c.direction, c.option_type)]
        first_strike = c.rolls[0].old_strike if c.rolls else c.strike
        buying_power = first_strike * 100 * c.contracts
    return OptionTrade(
        origin=origin,
        open_date=c.open_date,
        ticker=c.ticker,
        strategy=strategy,
        option_type=c.option_type,
        direction=c.direction,
        expiration_date=c.expiration_date,
        buying_power=buying_power,
        buy_price=c.buy_price,
        fees=c.fees,
        rolls_credit=0.0,
        last_trade_date=existing.last_trade_date if existing else "",
        strike=c.strike,
        entry_price=c.entry_price,
        contracts=c.contracts,
        status=c.status,
        close_date=c.close_date,
        close_price=c.close_price,
        # Keep a price typed in by hand when IBKR has no sale to offer.
        share_sale_price=c.share_sale_price
        if c.share_sale_price is not None or existing is None or c.status != "assigned"
        else existing.share_sale_price,
    )


@router.post("", response_model=ImportOut)
def run_import(payload: ImportIn) -> ImportOut:
    if _statement is None or any(key not in _preview for key in payload.keys):
        raise HTTPException(status_code=409, detail="This list is out of date. Fetch it again.")
    # Matched again, so pressing Import twice cannot add anything twice.
    actions = _match(list(_preview.values()))
    existing = {t.id: t for t in db.get_option_trades()}
    items = []
    created = updated = 0
    for key in dict.fromkeys(payload.keys):
        action, trade_id = actions[key]
        if action not in ("new", "update"):
            continue
        candidate = _preview[key]
        trade = _to_trade(
            candidate,
            payload.origins.get(key, payload.origin),
            existing[trade_id] if trade_id is not None else None,
        )
        rolls = [OptionRoll(**vars(r), trade_id=0) for r in candidate.rolls]
        items.append((trade_id, trade, rolls, candidate.execution_ids))
        created += action == "new"
        updated += action == "update"
    # Compared again with what is saved now, like the trades above.
    holdings, removed = [], []
    if payload.holdings and _statement.positions is not None:
        changes, _ = holding_changes(_statement.positions, db.get_holdings())
        for change in changes:
            if change.ticker not in payload.holdings:
                continue
            if change.action in ("new", "update"):
                holdings.append(to_holding(change))
            elif change.action == "remove":
                assert change.existing is not None and change.existing.id is not None
                removed.append(change.existing.id)
    history = []
    if payload.history:
        recorded = db.get_stock_transactions()
        history = [
            row
            for row, duplicate in new_transactions(_statement.executions, recorded)
            if not duplicate
        ]
    changed = len(holdings) + len(removed)

    if items or changed or history:
        # An import can replace saved trades, so it goes ahead only with a copy in hand.
        try:
            backup.back_up()
        except (OSError, sqlite3.Error) as exc:
            raise HTTPException(
                status_code=503, detail="Could not back up your data, so nothing was imported."
            ) from exc
    db.save_ibkr_import(items, holdings, removed, history)
    settings.save_import_start(_start)
    options_trades._price_cache.clear()
    holdings_api._price_cache.clear()
    return ImportOut(created=created, updated=updated, holdings=changed, history=len(history))
