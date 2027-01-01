import os
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlmodel import Session, create_engine, select

from backend.models import Holding, IbkrImport, OptionRoll, OptionTrade

_data_dir = os.environ.get("FOLIO_DATA_DIR")
DB_PATH = (
    Path(_data_dir) / "portfolio.db" if _data_dir else Path(__file__).parent.parent / "portfolio.db"
)
DB_PATH.parent.mkdir(parents=True, exist_ok=True)
engine = create_engine(f"sqlite:///{DB_PATH}")


def init_db() -> None:
    alembic_cfg = Config(Path(__file__).parent / "alembic.ini")
    command.upgrade(alembic_cfg, "head")


def get_holdings() -> list[Holding]:
    with Session(engine) as session:
        return list(session.exec(select(Holding).order_by("id")).all())


def create_holding(row: Holding) -> Holding:
    with Session(engine) as session:
        row.id = None
        session.add(row)
        session.commit()
        session.refresh(row)
        return row


def update_holding(holding_id: int, row: Holding) -> Holding | None:
    with Session(engine) as session:
        existing = session.get(Holding, holding_id)
        if existing is None:
            return None
        existing.company_name = row.company_name
        existing.ticker = row.ticker
        existing.shares_owned = row.shares_owned
        existing.avg_price = row.avg_price
        existing.fees = row.fees
        session.add(existing)
        session.commit()
        session.refresh(existing)
        return existing


def delete_holding(holding_id: int) -> bool:
    with Session(engine) as session:
        existing = session.get(Holding, holding_id)
        if existing is None:
            return False
        session.delete(existing)
        session.commit()
        return True


def get_option_trades() -> list[OptionTrade]:
    with Session(engine) as session:
        return list(session.exec(select(OptionTrade).order_by("id")).all())


def create_option_trade(row: OptionTrade) -> OptionTrade:
    with Session(engine) as session:
        row.id = None
        session.add(row)
        session.commit()
        session.refresh(row)
        return row


def update_option_trade(trade_id: int, row: OptionTrade) -> OptionTrade | None:
    with Session(engine) as session:
        existing = session.get(OptionTrade, trade_id)
        if existing is None:
            return None
        existing.origin = row.origin
        existing.open_date = row.open_date
        existing.ticker = row.ticker
        existing.strategy = row.strategy
        existing.option_type = row.option_type
        existing.direction = row.direction
        existing.expiration_date = row.expiration_date
        existing.buying_power = row.buying_power
        existing.buy_price = row.buy_price
        existing.fees = row.fees
        existing.rolls_credit = row.rolls_credit
        existing.last_trade_date = row.last_trade_date
        existing.strike = row.strike
        existing.entry_price = row.entry_price
        existing.contracts = row.contracts
        existing.status = row.status
        existing.close_date = row.close_date
        existing.close_price = row.close_price
        existing.share_sale_price = row.share_sale_price
        session.add(existing)
        session.commit()
        session.refresh(existing)
        return existing


def delete_option_trade(trade_id: int) -> bool:
    with Session(engine) as session:
        existing = session.get(OptionTrade, trade_id)
        if existing is None:
            return False
        for roll in session.exec(select(OptionRoll).where(OptionRoll.trade_id == trade_id)):
            session.delete(roll)
        # Forget where it came from, so it can be imported again.
        for row in session.exec(select(IbkrImport).where(IbkrImport.trade_id == trade_id)):
            session.delete(row)
        session.delete(existing)
        session.commit()
        return True


def get_option_trade(trade_id: int) -> OptionTrade | None:
    with Session(engine) as session:
        return session.get(OptionTrade, trade_id)


def get_option_rolls(trade_id: int | None = None) -> list[OptionRoll]:
    """Rolls in the order they were recorded, for one trade or for all."""
    query = select(OptionRoll).order_by("id")
    if trade_id is not None:
        query = query.where(OptionRoll.trade_id == trade_id)
    with Session(engine) as session:
        return list(session.exec(query).all())


def add_option_roll(roll: OptionRoll, buying_power: float | None = None) -> OptionTrade:
    """Save a roll and move its trade on to the new leg, together."""
    with Session(engine) as session:
        trade = session.get_one(OptionTrade, roll.trade_id)
        trade.strike = roll.new_strike
        trade.expiration_date = roll.new_expiration
        trade.entry_price = roll.new_premium
        if buying_power is not None and buying_power != trade.buying_power:
            roll.old_buying_power = trade.buying_power
            trade.buying_power = buying_power
        session.add(roll)
        session.add(trade)
        session.commit()
        session.refresh(trade)
        return trade


def undo_option_roll(roll_id: int) -> OptionTrade:
    """Delete a roll and put its trade back on the leg it replaced."""
    with Session(engine) as session:
        roll = session.get_one(OptionRoll, roll_id)
        trade = session.get_one(OptionTrade, roll.trade_id)
        trade.strike = roll.old_strike
        trade.expiration_date = roll.old_expiration
        trade.entry_price = roll.old_premium
        if roll.old_buying_power is not None:
            trade.buying_power = roll.old_buying_power
        session.delete(roll)
        session.add(trade)
        session.commit()
        session.refresh(trade)
        return trade


def get_ibkr_imports() -> dict[int, set[str]]:
    """The IBKR execution ids behind each imported trade."""
    imports: dict[int, set[str]] = {}
    with Session(engine) as session:
        for row in session.exec(select(IbkrImport)):
            imports.setdefault(row.trade_id, set()).add(row.execution_id)
    return imports


def save_ibkr_import(
    items: list[tuple[int | None, OptionTrade, list[OptionRoll], set[str]]],
) -> None:
    """Create or replace trades with their rolls, all or nothing."""
    with Session(engine) as session:
        for trade_id, trade, rolls, execution_ids in items:
            trade.id = trade_id
            saved = session.merge(trade)
            session.flush()
            assert saved.id is not None
            for table in (OptionRoll, IbkrImport):
                for row in session.exec(select(table).where(table.trade_id == saved.id)):
                    session.delete(row)
            for roll in rolls:
                roll.trade_id = saved.id
                session.add(roll)
            for execution_id in sorted(execution_ids):
                session.add(IbkrImport(trade_id=saved.id, execution_id=execution_id))
        session.commit()
