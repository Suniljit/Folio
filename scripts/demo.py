"""Run Folio on made-up trades and prices, for screenshots and manual checks.

    npm --prefix frontend run build
    uv run python scripts/demo.py            # http://127.0.0.1:8765

The data goes in a new temporary folder. Your database, Keychain, TWS and the
price feed are never touched.
"""

import argparse
import os
import sys
import tempfile
from datetime import date, timedelta
from pathlib import Path

import keyring
import uvicorn
from keyring.backend import KeyringBackend

# Yesterday's closes, so the day's change has something to show.
PREVIOUS_CLOSES = {"AAPL": 209.4, "MSFT": 436.2}
STOCK_PRICES = {"AAPL": 212.0, "MSFT": 431.0, "NVDA": 118.0, "AMD": 164.0, "GOOGL": 171.0}

# (ticker, strike) -> (option price, delta, theta). Anything else has no price.
OPTION_QUOTES = {
    ("NVDA", 125.0): (7.05, -0.92, -0.03),  # deep past strike: exercise risk
    ("AMD", 150.0): (1.10, -0.18, -0.09),  # profit target reached
    ("GOOGL", 165.0): (2.40, -0.31, -0.11),
}

# ticker -> days until (earnings, ex-dividend date)
EVENT_DAYS = {"AAPL": (27, 12), "MSFT": (26, None), "NVDA": (3, None), "AMD": (33, None)}


class MemoryKeyring(KeyringBackend):
    """Keeps anything saved on the Settings page out of the real Keychain."""

    priority = 1  # type: ignore[assignment]

    def __init__(self) -> None:
        self.store: dict[tuple[str, str], str] = {}

    def get_password(self, service: str, username: str) -> str | None:
        return self.store.get((service, username))

    def set_password(self, service: str, username: str, password: str) -> None:
        self.store[(service, username)] = password

    def delete_password(self, service: str, username: str) -> None:
        self.store.pop((service, username), None)


COMPANIES = {
    "AAPL": (
        "Consumer Electronics",
        "Apple Inc. designs, manufactures and markets smartphones, personal computers, tablets, "
        "wearables and accessories worldwide. It also sells advertising, cloud, payment and "
        "subscription services, including the App Store, Apple Music and Apple TV+.",
    ),
    "NVDA": ("Semiconductors", "NVIDIA Corporation designs graphics and computing chips."),
    "AMD": ("Semiconductors", "Advanced Micro Devices designs processors and graphics chips."),
    "MSFT": (
        "Software - Infrastructure",
        "Microsoft Corporation develops and supports software, services, devices and solutions "
        "worldwide, including Office, Azure, Windows, LinkedIn and Xbox.",
    ),
}


def use_fake_prices() -> None:
    from backend import events
    from backend.api import companies, holdings, options_trades
    from backend.companies import Company
    from backend.flags import market_today
    from backend.ibkr_client import OptionQuote, RollQuotes
    from backend.prices import Quote

    def fetch_prices(tickers: list[str]) -> dict[str, float | None]:
        return {ticker: STOCK_PRICES.get(ticker) for ticker in tickers}

    def fetch_quotes(tickers: list[str]) -> dict[str, Quote]:
        return {t: Quote(STOCK_PRICES.get(t), PREVIOUS_CLOSES.get(t)) for t in tickers}

    async def fetch_option_quote(
        ticker: str, expiration_date: str, strike: float, option_type: str
    ) -> OptionQuote:
        price, delta, theta = OPTION_QUOTES.get((ticker, strike), (None, None, None))
        return OptionQuote(price, delta, theta, STOCK_PRICES.get(ticker))

    async def ensure_connected() -> bool:
        return True

    def get_company(ticker: str) -> Company:
        return Company(*COMPANIES.get(ticker, ("", "")))

    def fetch_events(ticker: str) -> events.RawEvents:
        today = market_today()
        earnings, ex_dividend = EVENT_DAYS.get(ticker, (None, None))
        return events.RawEvents(
            earnings=() if earnings is None else (today + timedelta(days=earnings),),
            ex_dividend=None if ex_dividend is None else today + timedelta(days=ex_dividend),
        )

    async def fetch_roll_quotes(
        ticker: str, expiration_date: str, strike: float, option_type: str, today: date
    ) -> RollQuotes:
        held = OPTION_QUOTES.get((ticker, strike), (2.0, None, None))[0] or 2.0
        later = max(date.fromisoformat(expiration_date), today)
        return RollQuotes(
            current=OptionQuote(held, live=True),
            candidates=[
                (
                    (later + timedelta(days=days)).isoformat(),
                    strike - down,
                    OptionQuote(
                        round(held + extra - down * 0.22, 2), -0.6 + down * 0.03, live=True
                    ),
                )
                for days, extra in ((7, 0.35), (14, 0.9), (30, 1.8))
                for down in (0.0, 2.5, 5.0)
            ],
        )

    # setattr, because the fakes are deliberately different function objects.
    for module, fake in [
        (events, fetch_events),
        (holdings, fetch_quotes),
        (companies, get_company),
        (options_trades, fetch_prices),
        (options_trades, fetch_option_quote),
        (options_trades, ensure_connected),
        (options_trades, fetch_roll_quotes),
    ]:
        setattr(module, "_fetch" if module is events else fake.__name__, fake)


def seed() -> None:
    from backend import db
    from backend.flags import market_today
    from backend.models import Holding, OptionRoll, OptionTrade, StockTransaction

    def day(offset: int) -> str:
        return (market_today() + timedelta(days=offset)).isoformat()

    for company, ticker, shares, avg_price in [
        ("Apple", "AAPL", 100, 180.0),
        ("Microsoft", "MSFT", 25, 450.0),
    ]:
        db.create_holding(
            Holding(company_name=company, ticker=ticker, shares_owned=shares, avg_price=avg_price)
        )

    def put(ticker: str, strike: float, premium: float, opened: int, expires: int, **extra):
        return db.create_option_trade(
            OptionTrade(
                origin="Demo",
                open_date=day(opened),
                ticker=ticker,
                strategy="Cash-secured put",
                option_type="put",
                expiration_date=day(expires),
                strike=strike,
                entry_price=premium,
                buy_price=premium * 100,
                contracts=1,
                buying_power=strike * 100,
                fees=1.3,
                **extra,
            )
        )

    for ticker, side, shares, price, offset, note in [
        ("AAPL", "buy", 100, 180.0, -200, ""),
        ("MSFT", "buy", 25, 450.0, -90, ""),
        ("AMD", "buy", 100, 155.0, -70, "Assigned"),
        ("AMD", "sell", 100, 161.5, -68, ""),
    ]:
        db.create_stock_transaction(
            StockTransaction(
                ticker=ticker,
                date=day(offset),
                side=side,
                shares=shares,
                price=price,
                fees=1.0,
                note=note,
            )
        )

    put("NVDA", 125.0, 3.20, -30, 5)
    put("AMD", 150.0, 4.50, -20, 24)
    put("AAPL", 200.0, 2.80, -75, -40, status="expired", close_date=day(-40))
    put("MSFT", 420.0, 6.10, -60, -25, status="closed", close_date=day(-33), close_price=1.90)
    rolled = put("GOOGL", 170.0, 3.90, -45, -3)
    assert rolled.id is not None
    db.add_option_roll(
        OptionRoll(
            trade_id=rolled.id,
            roll_date=day(-7),
            contracts=1,
            old_strike=170.0,
            old_expiration=day(-3),
            old_premium=3.90,
            buyback_price=5.20,
            new_strike=165.0,
            new_expiration=day(31),
            new_premium=6.00,
            fees=1.3,
        )
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    port = parser.parse_args().port

    # Both must happen before backend is imported.
    os.environ["FOLIO_DATA_DIR"] = tempfile.mkdtemp(prefix="folio-demo-")
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    keyring.set_keyring(MemoryKeyring())

    from backend.db import init_db
    from backend.main import FRONTEND_DIST, app

    if not FRONTEND_DIST.exists():
        print("No built frontend. Run: npm --prefix frontend run build")
    use_fake_prices()
    init_db()
    seed()
    uvicorn.run(app, host="127.0.0.1", port=port)


if __name__ == "__main__":
    main()
