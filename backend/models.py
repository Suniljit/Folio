from typing import Optional

from sqlmodel import Field, SQLModel


class Holding(SQLModel, table=True):
    __tablename__ = "holdings"  # type: ignore[assignment]

    id: Optional[int] = Field(default=None, primary_key=True)
    company_name: str = Field(default="")
    ticker: str
    shares_owned: float = Field(default=0.0)
    avg_price: float = Field(default=0.0)
    fees: float = Field(default=0.0)


class OptionTrade(SQLModel, table=True):
    __tablename__ = "option_trades"  # type: ignore[assignment]

    id: Optional[int] = Field(default=None, primary_key=True)
    origin: str = Field(default="")
    open_date: str = Field(default="")
    ticker: str
    strategy: str = Field(default="")
    option_type: str = Field(default="")
    direction: str = Field(default="short")
    expiration_date: str = Field(default="")
    buying_power: float = Field(default=0.0)
    buy_price: float = Field(default=0.0)
    fees: float = Field(default=0.0)
    rolls_credit: float = Field(default=0.0)
    last_trade_date: str = Field(default="")
    strike: float = Field(default=0.0)
    entry_price: float = Field(default=0.0)
    contracts: float = Field(default=0.0)
    status: str = Field(default="open")
    close_date: str = Field(default="")
    close_price: Optional[float] = Field(default=None)
    # Per share, for a sold put that was assigned: what the shares were sold for.
    share_sale_price: Optional[float] = Field(default=None)


class OptionRoll(SQLModel, table=True):
    """One roll of a short option: the old leg ends and a new one is sold.

    Prices are per share. An assigned roll has share_sale_price (the shares were
    bought at old_strike and sold); otherwise buyback_price is set. The old_*
    fields let the latest roll be undone.
    """

    __tablename__ = "option_rolls"  # type: ignore[assignment]

    id: Optional[int] = Field(default=None, primary_key=True)
    trade_id: int = Field(index=True)
    roll_date: str
    assigned: bool = Field(default=False)
    contracts: float
    old_strike: float
    old_expiration: str
    old_premium: float
    buyback_price: Optional[float] = Field(default=None)
    share_sale_price: Optional[float] = Field(default=None)
    new_strike: float
    new_expiration: str
    new_premium: float
    fees: float = Field(default=0.0)


class IbkrImport(SQLModel, table=True):
    """One IBKR execution that an imported trade was built from."""

    __tablename__ = "ibkr_imports"  # type: ignore[assignment]

    id: Optional[int] = Field(default=None, primary_key=True)
    trade_id: int = Field(index=True)
    execution_id: str


class StockTransaction(SQLModel, table=True):
    """One purchase or sale of shares. A record only: holdings are kept separately."""

    __tablename__ = "stock_transactions"  # type: ignore[assignment]

    id: Optional[int] = Field(default=None, primary_key=True)
    ticker: str
    date: str
    side: str  # "buy" or "sell"
    shares: float
    price: float  # per share
    fees: float = Field(default=0.0)
    note: str = Field(default="")  # "Assigned" or "Exercised"
    # Set when it came from IBKR, so that it is only imported once.
    execution_id: Optional[str] = Field(default=None, index=True, unique=True)
