from datetime import date, datetime, timezone
from unittest.mock import patch

from backend import flags


def test_market_today_is_the_new_york_date():
    # 2 Jan, 11:30 in Singapore is still the evening of 1 Jan in New York.
    instant = datetime(2027, 1, 2, 3, 30, tzinfo=timezone.utc)
    with patch.object(flags, "datetime") as clock:
        clock.now.side_effect = lambda tz: instant.astimezone(tz)
        assert flags.market_today() == date(2027, 1, 1)
