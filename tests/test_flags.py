from datetime import date, datetime, timezone
from typing import Any
from unittest.mock import patch

from backend import flags
from backend.settings import AlertSettings


def _flags(**overrides) -> list[str]:
    values: dict[str, Any] = dict(
        option_type="put",
        direction="short",
        strike=100,
        remaining_dte=40,
        pct_pl=0.0,
        underlying=120.0,
        extrinsic=1.0,
        leg_age_days=30,
        rules=AlertSettings(),
    )
    return flags.needs_action(**values | overrides)


def test_half_the_premium_counts_only_early_in_the_leg():
    assert _flags(pct_pl=0.5, leg_age_days=14) == ["profit_target"]
    assert _flags(pct_pl=0.5, leg_age_days=15) == []


def test_the_higher_target_counts_at_any_age():
    assert _flags(pct_pl=0.8, leg_age_days=200) == ["profit_target"]
    assert _flags(pct_pl=0.79, leg_age_days=200) == []


def test_days_left_reminder_stops_where_near_expiry_starts():
    assert _flags(remaining_dte=22) == []
    assert _flags(remaining_dte=21) == ["review_window"]
    assert _flags(remaining_dte=7) == ["near_expiry"]
    assert _flags(remaining_dte=21, rules=AlertSettings(review_days=0)) == []


def test_market_today_is_the_new_york_date():
    # 2 Jan, 11:30 in Singapore is still the evening of 1 Jan in New York.
    instant = datetime(2027, 1, 2, 3, 30, tzinfo=timezone.utc)
    with patch.object(flags, "datetime") as clock:
        clock.now.side_effect = lambda tz: instant.astimezone(tz)
        assert flags.market_today() == date(2027, 1, 1)
