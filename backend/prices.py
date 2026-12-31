import math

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
