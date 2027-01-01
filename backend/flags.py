"""Which open option positions need a look."""

from datetime import date, datetime
from zoneinfo import ZoneInfo

NEAR_EXPIRY_DAYS = 7
PROFIT_TARGET = 0.5  # share of the latest leg's premium
LOW_EXTRINSIC = 0.10  # dollars per share


def market_today() -> date:
    """Today in New York, so a US option is not past expiry while its market is still open."""
    return datetime.now(ZoneInfo("America/New_York")).date()


def intrinsic_value(option_type: str, strike: float, underlying: float) -> float:
    gain = underlying - strike if option_type == "call" else strike - underlying
    return max(gain, 0.0)


def extrinsic_value(
    option_type: str, strike: float, underlying: float | None, price: float | None
) -> float | None:
    """Time value left per share. A mark below intrinsic value counts as none left."""
    if underlying is None or price is None:
        return None
    return round(max(price - intrinsic_value(option_type, strike, underlying), 0.0), 4)


def needs_action(
    *,
    option_type: str,
    direction: str,
    strike: float,
    remaining_dte: int,
    pct_pl: float | None,
    underlying: float | None,
    extrinsic: float | None,
) -> list[str]:
    """Flags for an open trade. Past expiry is shown separately, so nothing is flagged then."""
    if remaining_dte < 0:
        return []
    flags = []
    # Only the seller can be assigned.
    in_the_money = (
        direction == "short"
        and underlying is not None
        and intrinsic_value(option_type, strike, underlying) > 0
    )
    if in_the_money and extrinsic is not None and extrinsic <= LOW_EXTRINSIC:
        flags.append("exercise_risk")
    if in_the_money:
        flags.append("past_strike")
    if pct_pl is not None and pct_pl >= PROFIT_TARGET:
        flags.append("profit_target")
    if remaining_dte <= NEAR_EXPIRY_DAYS:
        flags.append("near_expiry")
    return flags
