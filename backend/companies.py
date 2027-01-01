"""What each company does, from Yahoo Finance.

Kept in memory only: a description barely changes, and nothing here is the
user's own data.
"""

import time
from dataclasses import dataclass

import yfinance as yf
from loguru import logger

# How long to wait before asking again after finding nothing.
_RETRY_AFTER = 300.0


@dataclass(frozen=True)
class Company:
    industry: str = ""
    description: str = ""


_cache: dict[str, Company] = {}
_missed: dict[str, float] = {}


def get_company(ticker: str) -> Company:
    """Industry and business summary; both empty when neither can be found."""
    if ticker in _cache:
        return _cache[ticker]
    missed = _missed.get(ticker)
    if missed is not None and time.monotonic() - missed < _RETRY_AFTER:
        return Company()
    try:
        info = yf.Ticker(ticker).info
        company = Company(
            # Funds have a category where companies have an industry.
            industry=str(info.get("industry") or info.get("category") or ""),
            description=str(info.get("longBusinessSummary") or ""),
        )
    except Exception as exc:
        logger.warning("Company lookup failed for {}: {}", ticker, exc)
        company = Company()
    if company.description:
        _cache[ticker] = company
    else:
        _missed[ticker] = time.monotonic()
    return company
