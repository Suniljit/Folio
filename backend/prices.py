import math
from dataclasses import dataclass

import yfinance as yf
from loguru import logger


def fetch_prices(tickers: list[str]) -> dict[str, float | None]:
    """Latest price per ticker; None when no usable price is available."""
    prices: dict[str, float | None] = {}
    for ticker in tickers:
        try:
            raw = yf.Ticker(ticker).fast_info.last_price
            price = float(raw) if raw is not None else None
            prices[ticker] = (
                price if price is not None and math.isfinite(price) and price > 0 else None
            )
        except Exception as exc:
            logger.warning("Price fetch failed for {}: {}", ticker, exc)
            prices[ticker] = None
    return prices


@dataclass(frozen=True)
class Quote:
    """previous_close is the last regular session before the one `price` belongs to."""

    price: float | None = None
    previous_close: float | None = None


def _usable(raw: float | None) -> float | None:
    price = float(raw) if raw is not None else None
    return price if price is not None and math.isfinite(price) and price > 0 else None


def fetch_quotes(tickers: list[str]) -> dict[str, Quote]:
    """Latest price and previous close per ticker; either is None when unavailable."""
    quotes: dict[str, Quote] = {}
    for ticker in tickers:
        price = previous = None
        try:
            info = yf.Ticker(ticker).fast_info
            price = _usable(info.last_price)
            # Read from the history already fetched for the price.
            previous = _usable(info.regular_market_previous_close)
        except Exception as exc:
            logger.warning("Quote fetch failed for {}: {}", ticker, exc)
        quotes[ticker] = Quote(price, previous)
    return quotes
