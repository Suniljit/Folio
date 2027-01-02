import re
from datetime import date

from pydantic import BaseModel, SecretStr, field_validator, model_validator

TICKER_PATTERN = r"^[A-Z]{1,5}$"


def _require_ticker(v: str) -> str:
    v = v.strip().upper()
    if not re.match(TICKER_PATTERN, v):
        raise ValueError("Ticker must be 1-5 uppercase letters")
    return v


def _require_non_empty(v: str, label: str) -> str:
    v = v.strip()
    if not v:
        raise ValueError(f"{label} is required")
    return v


def _require_date(v: str, label: str) -> str:
    v = v.strip()
    if not v:
        raise ValueError(f"{label} is required")
    try:
        date.fromisoformat(v)
    except ValueError:
        raise ValueError(f"{label} must be a valid date") from None
    return v


def _optional_date(v: str, label: str) -> str:
    v = v.strip()
    if not v:
        return v
    try:
        date.fromisoformat(v)
    except ValueError:
        raise ValueError(f"{label} must be a valid date") from None
    return v


class HoldingIn(BaseModel):
    company_name: str
    ticker: str
    shares_owned: float
    avg_price: float
    fees: float = 0.0

    @field_validator("company_name")
    @classmethod
    def validate_company_name(cls, v: str) -> str:
        return _require_non_empty(v, "Company name")

    @field_validator("ticker")
    @classmethod
    def validate_ticker(cls, v: str) -> str:
        return _require_ticker(v)

    @field_validator("shares_owned")
    @classmethod
    def validate_shares_owned(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("Shares owned must be greater than 0")
        return v

    @field_validator("avg_price")
    @classmethod
    def validate_avg_price(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("Average price must be greater than 0")
        return v

    @field_validator("fees")
    @classmethod
    def validate_fees(cls, v: float) -> float:
        if v < 0:
            raise ValueError("Fees cannot be negative")
        return v


class HoldingOut(BaseModel):
    id: int
    company_name: str
    ticker: str
    shares_owned: float
    avg_price: float
    fees: float
    current_price: float | None
    total_cost: float
    market_value: float | None
    unrealized_pl: float | None
    # unrealized_pl as a share of total_cost.
    unrealized_pct: float | None
    # Move since the previous close: per share, as a fraction, and on all the shares.
    day_change: float | None
    day_change_pct: float | None
    day_value_change: float | None


class Totals(BaseModel):
    """market_value and unrealized_pl cover priced holdings only; None if none are priced."""

    market_value: float | None
    total_cost: float
    unrealized_pl: float | None
    unpriced_count: int = 0
    # Holdings with no previous close or price are left out of the day's change.
    day_change: float | None = None
    day_change_pct: float | None = None
    day_unknown_count: int = 0


class HoldingsResponse(BaseModel):
    holdings: list[HoldingOut]
    totals: Totals


class OptionTradeIn(BaseModel):
    origin: str
    open_date: str
    ticker: str
    strategy: str
    option_type: str
    direction: str
    expiration_date: str
    buying_power: float
    buy_price: float
    fees: float
    rolls_credit: float = 0.0
    last_trade_date: str = ""
    strike: float
    entry_price: float
    contracts: float
    status: str = "open"
    close_date: str = ""
    close_price: float | None = None
    share_sale_price: float | None = None

    @field_validator("share_sale_price")
    @classmethod
    def validate_share_sale_price(cls, v: float | None) -> float | None:
        if v is not None and v < 0:
            raise ValueError("Share sale price cannot be negative")
        return v

    @field_validator("status")
    @classmethod
    def validate_status(cls, v: str) -> str:
        v = v.strip().lower()
        if v not in ("open", "closed", "expired", "assigned"):
            raise ValueError("Status must be 'open', 'closed', 'expired' or 'assigned'")
        return v

    @field_validator("close_date")
    @classmethod
    def validate_close_date(cls, v: str) -> str:
        return _optional_date(v, "Close date")

    @field_validator("close_price")
    @classmethod
    def validate_close_price(cls, v: float | None) -> float | None:
        if v is not None and v < 0:
            raise ValueError("Close price cannot be negative")
        return v

    @field_validator("origin")
    @classmethod
    def validate_origin(cls, v: str) -> str:
        return _require_non_empty(v, "Origin")

    @field_validator("ticker")
    @classmethod
    def validate_ticker(cls, v: str) -> str:
        return _require_ticker(v)

    @field_validator("strategy")
    @classmethod
    def validate_strategy(cls, v: str) -> str:
        return _require_non_empty(v, "Strategy")

    @field_validator("option_type")
    @classmethod
    def validate_option_type(cls, v: str) -> str:
        v = v.strip().lower()
        if v not in ("call", "put"):
            raise ValueError("Option type must be 'call' or 'put'")
        return v

    @field_validator("direction")
    @classmethod
    def validate_direction(cls, v: str) -> str:
        v = v.strip().lower()
        if v not in ("long", "short"):
            raise ValueError("Direction must be 'long' or 'short'")
        return v

    @field_validator("open_date")
    @classmethod
    def validate_open_date(cls, v: str) -> str:
        return _require_date(v, "Open date")

    @field_validator("expiration_date")
    @classmethod
    def validate_expiration_date(cls, v: str) -> str:
        return _require_date(v, "Expiration date")

    @field_validator("last_trade_date")
    @classmethod
    def validate_last_trade_date(cls, v: str) -> str:
        return _optional_date(v, "Last trade date")

    @field_validator("strike")
    @classmethod
    def validate_strike(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("Strike must be greater than 0")
        return v

    @field_validator("entry_price")
    @classmethod
    def validate_entry_price(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("Entry price must be greater than 0")
        return v

    @field_validator("contracts")
    @classmethod
    def validate_contracts(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("Contracts must be greater than 0")
        if v != int(v):
            raise ValueError("Contracts must be a whole number")
        return v

    @field_validator("buying_power")
    @classmethod
    def validate_buying_power(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("Buying power must be greater than 0")
        return v

    @field_validator("buy_price")
    @classmethod
    def validate_buy_price(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("Buy price must be greater than 0")
        return v

    @field_validator("fees")
    @classmethod
    def validate_fees(cls, v: float) -> float:
        if v < 0:
            raise ValueError("Fees cannot be negative")
        return v

    @model_validator(mode="after")
    def validate_date_order(self) -> "OptionTradeIn":
        if date.fromisoformat(self.expiration_date) < date.fromisoformat(self.open_date):
            raise ValueError("Expiration date must not be before open date")
        return self

    @model_validator(mode="after")
    def validate_closing_fields(self) -> "OptionTradeIn":
        if self.status == "open":
            self.close_date = ""
        # Only a sold put leaves you with shares to sell.
        if (self.status, self.direction, self.option_type) != ("assigned", "short", "put"):
            self.share_sale_price = None
        if self.status != "closed":
            self.close_price = None
        elif self.close_price is None:
            raise ValueError("Close price is required for a closed trade")
        if self.close_date and date.fromisoformat(self.close_date) < date.fromisoformat(
            self.open_date
        ):
            raise ValueError("Close date must not be before open date")
        return self


class OptionRollIn(BaseModel):
    """A roll of a short option. Prices are per share."""

    roll_date: str
    assigned: bool = False
    buyback_price: float | None = None
    share_sale_price: float | None = None
    new_strike: float
    new_expiration: str
    new_premium: float
    fees: float = 0.0

    @field_validator("roll_date")
    @classmethod
    def validate_roll_date(cls, v: str) -> str:
        return _require_date(v, "Roll date")

    @field_validator("new_expiration")
    @classmethod
    def validate_new_expiration(cls, v: str) -> str:
        return _require_date(v, "New expiration date")

    @field_validator("new_strike")
    @classmethod
    def validate_new_strike(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("New strike must be greater than 0")
        return v

    @field_validator("new_premium")
    @classmethod
    def validate_new_premium(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("New option sell price must be greater than 0")
        return v

    @field_validator("buyback_price", "share_sale_price")
    @classmethod
    def validate_prices(cls, v: float | None) -> float | None:
        if v is not None and v < 0:
            raise ValueError("Price cannot be negative")
        return v

    @field_validator("fees")
    @classmethod
    def validate_fees(cls, v: float) -> float:
        if v < 0:
            raise ValueError("Fees cannot be negative")
        return v

    @model_validator(mode="after")
    def validate_prices_for_kind(self) -> "OptionRollIn":
        if self.assigned:
            self.buyback_price = None
            if self.share_sale_price is None:
                raise ValueError("Stock sell price is required for an assigned roll")
        else:
            self.share_sale_price = None
            if self.buyback_price is None:
                raise ValueError("Buyback price is required")
        if date.fromisoformat(self.new_expiration) < date.fromisoformat(self.roll_date):
            raise ValueError("New expiration date must not be before the roll date")
        return self


class OptionRollOut(BaseModel):
    id: int
    roll_date: str
    assigned: bool
    contracts: float
    old_strike: float
    old_expiration: str
    old_premium: float
    buyback_price: float | None
    share_sale_price: float | None
    new_strike: float
    new_expiration: str
    new_premium: float
    fees: float
    net: float


class RollCandidate(BaseModel):
    expiration_date: str
    strike: float
    # Per share, what the new option would sell for.
    premium: float
    # False when premium is an older price, not the middle of a bid and ask.
    live: bool
    delta: float | None
    # Dollars for the whole roll before fees; negative means it costs money.
    net_credit: float
    breakeven: float
    days_later: int


class RollCandidatesResponse(BaseModel):
    """What it costs to buy back the held option, and what it could be rolled into."""

    buyback_price: float
    buyback_live: bool
    candidates: list[RollCandidate]


class OptionTradeOut(BaseModel):
    id: int
    origin: str
    open_date: str
    ticker: str
    strategy: str
    option_type: str
    direction: str
    expiration_date: str
    buying_power: float
    buy_price: float
    fees: float
    rolls_credit: float
    last_trade_date: str
    strike: float
    entry_price: float
    contracts: float
    status: str
    close_date: str
    close_price: float | None
    share_sale_price: float | None
    entry_value: float
    remaining_dte: int
    current_price: float | None
    pl_open: float | None
    pct_pl: float | None
    total_pl: float | None
    roi: float | None
    return_per_month: float | None
    underlying_price: float | None
    delta: float | None
    theta: float | None
    extrinsic_value: float | None
    premium_left: float | None
    premium_left_per_month: float | None
    flags: list[str]
    rolls: list[OptionRollOut]
    total_rolls_credit: float
    total_fees: float
    # total_pl as a share of the premium behind it, so the two always agree in sign.
    pct_of_premium: float | None
    # Where a sold option breaks even at expiry; None for a bought one.
    breakeven: float | None
    # How far the stock is above (+) or below (-) the strike, as a share of it.
    strike_distance: float | None


class OptionTradesResponse(BaseModel):
    option_trades: list[OptionTradeOut]
    ibkr_connected: bool = True


class IbkrSettingsIn(BaseModel):
    host: str
    port: int
    client_id: int
    flex_query_id: str = ""
    # None keeps the saved token, an empty string removes it.
    flex_token: SecretStr | None = None

    @field_validator("host")
    @classmethod
    def validate_host(cls, v: str) -> str:
        v = v.strip()
        if not re.match(r"^[A-Za-z0-9.:-]{1,253}$", v):
            raise ValueError("Host must be a hostname or IP address")
        return v

    @field_validator("port")
    @classmethod
    def validate_port(cls, v: int) -> int:
        if not 1 <= v <= 65535:
            raise ValueError("Port must be between 1 and 65535")
        return v

    @field_validator("client_id")
    @classmethod
    def validate_client_id(cls, v: int) -> int:
        if v < 0:
            raise ValueError("Client ID cannot be negative")
        return v

    @field_validator("flex_query_id")
    @classmethod
    def validate_flex_query_id(cls, v: str) -> str:
        v = v.strip()
        if v and not re.match(r"^[0-9]{1,20}$", v):
            raise ValueError("Query ID must be a number")
        return v

    @field_validator("flex_token")
    @classmethod
    def validate_flex_token(cls, v: SecretStr | None) -> SecretStr | None:
        if v is None:
            return v
        token = v.get_secret_value().strip()
        if token and not re.match(r"^[A-Za-z0-9]{1,100}$", token):
            raise ValueError("Token must be letters and numbers only")
        return SecretStr(token)


class IbkrSettingsOut(BaseModel):
    host: str
    port: int
    client_id: int
    flex_query_id: str
    has_flex_token: bool
    secure_storage: bool


class AlertSettingsIn(BaseModel):
    early_profit_pct: float
    early_days: int
    profit_pct: float
    review_days: int
    near_expiry_days: int
    low_extrinsic: float

    @field_validator("early_profit_pct", "profit_pct")
    @classmethod
    def validate_percent(cls, v: float) -> float:
        if not 1 <= v <= 100:
            raise ValueError("Enter a percentage from 1 to 100")
        return v

    @field_validator("early_days", "review_days", "near_expiry_days")
    @classmethod
    def validate_days(cls, v: int) -> int:
        if not 0 <= v <= 365:
            raise ValueError("Enter a number of days from 0 to 365")
        return v

    @field_validator("low_extrinsic")
    @classmethod
    def validate_low_extrinsic(cls, v: float) -> float:
        if not 0 <= v <= 100:
            raise ValueError("Enter an amount from 0 to 100")
        return v


class IbkrTestIn(BaseModel):
    host: str
    port: int
    client_id: int

    _host = field_validator("host")(IbkrSettingsIn.validate_host.__func__)
    _port = field_validator("port")(IbkrSettingsIn.validate_port.__func__)
    _client_id = field_validator("client_id")(IbkrSettingsIn.validate_client_id.__func__)


class IbkrTestOut(BaseModel):
    ok: bool
    message: str


class ImportPreviewIn(BaseModel):
    # Left out, it reads from where the last import did.
    start_date: str | None = None

    @field_validator("start_date")
    @classmethod
    def validate_start_date(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = _require_date(v, "Start date")
        earliest = date(date.today().year - 4, 1, 1)
        if date.fromisoformat(v) < earliest:
            raise ValueError(f"IBKR statements go back to {earliest} at most")
        return v


class ImportCandidate(BaseModel):
    key: str
    action: str  # "new", "update", "imported" or "review"
    possible_duplicate: bool
    ticker: str
    option_type: str
    direction: str
    strike: float
    expiration_date: str
    open_date: str
    contracts: float
    buy_price: float
    status: str
    roll_count: int


class HoldingCandidate(BaseModel):
    """A stock held at IBKR, in Folio, or both.

    action is "new", "update", "unchanged", "remove" (only in Folio) or "review"
    (Folio has more than one row for the ticker).
    """

    ticker: str
    action: str
    shares: float | None  # what IBKR holds; None for "remove"
    avg_price: float | None
    current_shares: float | None  # what Folio holds; None for "new"
    current_avg_price: float | None


class StockCandidate(BaseModel):
    """A purchase or sale that is not yet in Folio's history."""

    ticker: str
    date: str
    side: str
    shares: float
    price: float
    # A typed entry has the same ticker, date and side, so it is not added again.
    possible_duplicate: bool


class ImportPreview(BaseModel):
    trades: list[ImportCandidate]
    holdings: list[HoldingCandidate]
    stock_transactions: list[StockCandidate]
    warnings: list[str]
    start_date: str
    end_date: str


class ImportIn(BaseModel):
    keys: list[str]
    origin: str  # for new trades not named in origins
    origins: dict[str, str] = {}  # by trade key
    holdings: list[str] = []  # tickers
    history: bool = False  # add the new share purchases and sales

    @field_validator("origin")
    @classmethod
    def validate_origin(cls, v: str) -> str:
        return _require_non_empty(v, "Origin")

    @field_validator("origins")
    @classmethod
    def validate_origins(cls, v: dict[str, str]) -> dict[str, str]:
        return {key: _require_non_empty(origin, "Origin") for key, origin in v.items()}


class ImportOut(BaseModel):
    created: int
    updated: int
    holdings: int = 0  # added, updated or removed
    history: int = 0


class StockTransactionIn(BaseModel):
    ticker: str
    date: str
    side: str
    shares: float
    price: float
    fees: float = 0.0

    @field_validator("ticker")
    @classmethod
    def validate_ticker(cls, v: str) -> str:
        return _require_ticker(v)

    @field_validator("date")
    @classmethod
    def validate_date(cls, v: str) -> str:
        return _require_date(v, "Date")

    @field_validator("side")
    @classmethod
    def validate_side(cls, v: str) -> str:
        if v not in ("buy", "sell"):
            raise ValueError("Side must be 'buy' or 'sell'")
        return v

    @field_validator("shares")
    @classmethod
    def validate_shares(cls, v: float) -> float:
        if not v > 0:
            raise ValueError("Shares must be greater than 0")
        return v

    @field_validator("price", "fees")
    @classmethod
    def validate_amount(cls, v: float) -> float:
        if not v >= 0:
            raise ValueError("Cannot be negative")
        return v


class StockTransactionOut(BaseModel):
    id: int
    ticker: str
    date: str
    side: str
    shares: float
    price: float
    fees: float
    note: str
    imported: bool
    # What was paid for a buy, or received for a sale, fees included.
    amount: float


class TickerExposure(BaseModel):
    ticker: str
    shares_value: float | None
    put_obligation: float
    buying_power: float
    exposure: float | None
    share_of_total: float | None


class ExposureResponse(BaseModel):
    """total_exposure leaves out the tickers listed in unpriced_tickers."""

    tickers: list[TickerExposure]
    total_exposure: float
    total_put_obligation: float
    total_buying_power: float
    unpriced_tickers: list[str]


class ResultGroup(BaseModel):
    """Finished trades added together. return_per_month is per dollar of buying power."""

    label: str
    trades: int
    wins: int
    # Assigned puts with no share sale price, so only their premium is counted.
    unsold: int
    pl: float
    return_per_month: float | None


class ProfitPoint(BaseModel):
    """One day on which trades finished. total is the running profit up to then."""

    date: str
    pl: float
    total: float


class ResultsResponse(BaseModel):
    total: ResultGroup
    running: list[ProfitPoint]
    # None when there is no such trade. A trade that broke even is neither.
    average_win: float | None
    average_loss: float | None
    average_days_held: float | None
    by_month: list[ResultGroup]
    by_ticker: list[ResultGroup]
    by_origin: list[ResultGroup]


class PremiumMonth(BaseModel):
    month: str
    by_ticker: dict[str, float]
    total: float


class PremiumResponse(BaseModel):
    """undated is hand-entered roll credit; it is part of totals_by_ticker and total."""

    tickers: list[str]
    months: list[PremiumMonth]
    undated: dict[str, float]
    undated_total: float
    totals_by_ticker: dict[str, float]
    total: float


class IndustryExposure(BaseModel):
    # Empty when no industry is known for the tickers.
    industry: str
    tickers: list[str]
    # Leaves out unpriced tickers; None if none of them are priced.
    exposure: float | None
    share_of_total: float | None


class IndustryResponse(BaseModel):
    industries: list[IndustryExposure]


class CompanyOut(BaseModel):
    """Empty strings when Yahoo Finance has nothing on the ticker."""

    industry: str
    description: str


class TickerEventsOut(BaseModel):
    """Upcoming dates only; None when none is known. available is False if the lookup failed."""

    earnings_date: str | None
    earnings_estimated: bool
    ex_dividend_date: str | None
    available: bool


class EventsResponse(BaseModel):
    events: dict[str, TickerEventsOut]
