"""Upcoming earnings and ex-dividend dates from yfinance.

The price feed's own calendar is not used: it converts timestamps in the
computer's time zone, which can move a date by a day.
"""

import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

import yfinance as yf
from loguru import logger

_CACHE_TTL = 6 * 3600
_FAILURE_TTL = 300
_NEW_YORK = ZoneInfo("America/New_York")


@dataclass
class RawEvents:
    earnings: tuple[date, ...] = ()
    earnings_estimated: bool = False
    ex_dividend: date | None = None
    available: bool = True  # False when the lookup failed


_cache: dict[str, tuple[float, RawEvents]] = {}


def parse_events(info: dict) -> RawEvents:
    # Earnings come as a moment, dated in New York; an ex-dividend date is UTC midnight.
    earnings = tuple(
        datetime.fromtimestamp(info[key], _NEW_YORK).date()
        for key in ("earningsTimestamp", "earningsTimestampStart")
        if info.get(key)
    )
    ex_dividend = info.get("exDividendDate")
    return RawEvents(
        earnings=earnings,
        earnings_estimated=bool(info.get("isEarningsDateEstimate")),
        ex_dividend=datetime.fromtimestamp(ex_dividend, UTC).date() if ex_dividend else None,
    )


def _fetch(ticker: str) -> RawEvents:
    try:
        info = yf.Ticker(ticker).info
        if not info or "quoteType" not in info:
            raise ValueError("no data returned")
        return parse_events(info)
    except Exception as exc:
        logger.warning("Earnings and dividend dates unavailable for {}: {}", ticker, exc)
        return RawEvents(available=False)


def _cached(ticker: str) -> RawEvents:
    now = time.monotonic()
    cached = _cache.get(ticker)
    if cached is not None:
        ttl = _CACHE_TTL if cached[1].available else _FAILURE_TTL
        if now - cached[0] < ttl:
            return cached[1]
    events = _fetch(ticker)
    _cache[ticker] = (now, events)
    return events


def get_events(tickers: list[str]) -> dict[str, RawEvents]:
    with ThreadPoolExecutor(max_workers=8) as pool:
        return dict(zip(tickers, pool.map(_cached, tickers), strict=True))
