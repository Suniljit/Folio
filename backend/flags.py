"""Which open option positions need a look."""

from datetime import date, datetime
from zoneinfo import ZoneInfo

from backend.settings import AlertSettings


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
    leg_age_days: int | None,
    rules: AlertSettings,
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
    if in_the_money and extrinsic is not None and extrinsic <= rules.low_extrinsic:
        flags.append("exercise_risk")
    if in_the_money:
        flags.append("past_strike")
    if pct_pl is not None:
        early = leg_age_days is not None and leg_age_days <= rules.early_days
        # Rounded, so that exactly 80% is not lost to floating point.
        earned = round(pct_pl * 100, 6)
        if earned >= rules.profit_pct or (early and earned >= rules.early_profit_pct):
            flags.append("profit_target")
    if remaining_dte <= rules.near_expiry_days:
        flags.append("near_expiry")
    elif remaining_dte <= rules.review_days:
        flags.append("review_window")
    return flags
