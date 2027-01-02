import asyncio
import math
from dataclasses import dataclass
from datetime import date, timedelta

from ib_async import IB, Contract, Option, Stock, Ticker
from loguru import logger

from backend.settings import load_ibkr_settings

_CONNECT_TIMEOUT = 4.0

_ib = IB()
_connect_lock = asyncio.Lock()


async def ensure_connected() -> bool:
    if _ib.isConnected():
        return True
    async with _connect_lock:
        if _ib.isConnected():
            return True
        config = load_ibkr_settings()
        try:
            await _ib.connectAsync(
                config.host,
                config.port,
                clientId=config.client_id,
                timeout=_CONNECT_TIMEOUT,
                readonly=True,
            )
            logger.info("Connected to IBKR TWS at {}:{}", config.host, config.port)
            return True
        except Exception as exc:
            logger.warning("IBKR connection failed ({}:{}): {}", config.host, config.port, exc)
            return False


async def check_connection(host: str, port: int, client_id: int) -> tuple[bool, str]:
    """Whether TWS accepts these values, with a reason a person can act on."""
    address = f"{host}:{port}"
    live = _ib.client
    # TWS refuses a second connection under the same client ID.
    if _ib.isConnected() and (live.host, live.port, live.clientId) == (host, port, client_id):
        return True, f"Connected to TWS at {address}."
    probe = IB()
    try:
        await probe.connectAsync(
            host, port, clientId=client_id, timeout=_CONNECT_TIMEOUT, readonly=True
        )
        return True, f"Connected to TWS at {address}."
    except ConnectionRefusedError:
        return (
            False,
            f"Nothing answered at {address}. Open TWS and enable its API, or check the port.",
        )
    except TimeoutError:
        return False, (
            f"TWS at {address} did not reply. Accept the connection in TWS if it asks, "
            "or try another client ID."
        )
    except Exception as exc:
        logger.warning("IBKR connection test failed ({}): {}", address, exc)
        return False, f"Could not connect to {address}. Check the host and port."
    finally:
        probe.disconnect()


def disconnect() -> None:
    if _ib.isConnected():
        _ib.disconnect()


def _valid(price: float | None) -> bool:
    return price is not None and not math.isnan(price) and price > 0


def _resolve_price(t: Ticker) -> float | None:
    if _valid(t.bid) and _valid(t.ask):
        return round((t.bid + t.ask) / 2, 4)
    if _valid(t.last):
        return t.last
    if _valid(t.close):
        return t.close
    return None


@dataclass
class OptionQuote:
    price: float | None
    delta: float | None = None  # per share, negative for puts
    theta: float | None = None  # per share per day
    underlying_price: float | None = None
    # False when there is no bid and ask, so the price is an older trade or close.
    live: bool = False


def _greek(value: float | None) -> float | None:
    # IBKR sends -2 for "not computed", and ib_async passes it through for theta.
    if value is None or not math.isfinite(value) or value == -2:
        return None
    return value


def _to_quote(t: Ticker) -> OptionQuote:
    greeks = t.modelGreeks
    live = _valid(t.bid) and _valid(t.ask)
    if greeks is None:
        return OptionQuote(price=_resolve_price(t), live=live)
    return OptionQuote(
        live=live,
        price=_resolve_price(t),
        delta=_greek(greeks.delta),
        theta=_greek(greeks.theta),
        underlying_price=greeks.undPrice if _valid(greeks.undPrice) else None,
    )


async def fetch_option_quote(
    ticker: str, expiration_date: str, strike: float, option_type: str
) -> OptionQuote | None:
    if not await ensure_connected():
        return None
    try:
        right = "C" if option_type.lower() == "call" else "P"
        expiry = expiration_date.replace("-", "")
        contract = Option(ticker, expiry, strike, right, exchange="SMART", currency="USD")
        qualified = await _ib.qualifyContractsAsync(contract)
        if not qualified or not isinstance(qualified[0], Contract):
            logger.warning(
                "IBKR could not qualify contract {} {} {} {}",
                ticker,
                expiration_date,
                strike,
                option_type,
            )
            return None
        [ticker_data] = await _ib.reqTickersAsync(qualified[0])
        return _to_quote(ticker_data)
    except Exception as exc:
        logger.warning(
            "IBKR price fetch failed for {} {} {} {}: {}",
            ticker,
            expiration_date,
            strike,
            option_type,
            exc,
        )
        return None


class ChainError(Exception):
    """Why no strikes can be offered, in words for the user."""


_CHAIN_TIMEOUT = 45.0
# How far past the current expiry to look: about a week, two weeks and a month.
_EXPIRY_OFFSETS = (7, 14, 30)
# The current strike and this many more, in the direction that gives more room.
_EXTRA_STRIKES = 2


def pick_expirations(expirations: list[str], after: date) -> list[str]:
    """The first listed expiry at least each offset past `after`. Dates are YYYYMMDD."""
    picked: list[str] = []
    for offset in _EXPIRY_OFFSETS:
        earliest = f"{after + timedelta(days=offset):%Y%m%d}"
        later = [e for e in sorted(expirations) if e >= earliest and e not in picked]
        if later:
            picked.append(later[0])
    return picked


def pick_strikes(strikes: list[float], option_type: str, current: float) -> list[float]:
    """The current strike and the next ones down for a put, or up for a call."""
    if option_type == "put":
        safer = sorted((s for s in strikes if s <= current), reverse=True)
    else:
        safer = sorted(s for s in strikes if s >= current)
    return safer[: _EXTRA_STRIKES + 1]


@dataclass
class RollQuotes:
    current: OptionQuote
    # (expiration YYYY-MM-DD, strike, quote)
    candidates: list[tuple[str, float, OptionQuote]]


async def _roll_quotes(
    ticker: str, expiration_date: str, strike: float, option_type: str, today: date
) -> RollQuotes:
    right = "C" if option_type == "call" else "P"
    [stock] = await _ib.qualifyContractsAsync(Stock(ticker, "SMART", "USD"))
    if not isinstance(stock, Contract):
        raise ChainError(f"TWS does not know the ticker {ticker}.")
    chains = await _ib.reqSecDefOptParamsAsync(ticker, "", "STK", stock.conId)
    # Adjusted contracts after a split or merger have another trading class.
    expirations = {
        e
        for c in chains
        if c.exchange == "SMART" and c.tradingClass == ticker
        for e in c.expirations
    }
    after = max(date.fromisoformat(expiration_date), today)
    wanted = pick_expirations(list(expirations), after)
    if not wanted:
        raise ChainError("TWS lists no later expiry for this ticker.")

    async def listed(expiry: str) -> list[Contract]:
        # Without a strike, TWS answers with every contract listed for that expiry.
        details = await _ib.reqContractDetailsAsync(
            Option(ticker, expiry, right=right, exchange="SMART", currency="USD")
        )
        by_strike = {
            d.contract.strike: d.contract
            for d in details
            if d.contract is not None and d.contract.tradingClass == ticker
        }
        return [by_strike[s] for s in pick_strikes(list(by_strike), option_type, strike)]

    contracts = [c for chosen in await asyncio.gather(*map(listed, wanted)) for c in chosen]
    if not contracts:
        raise ChainError("TWS lists no suitable strikes for the later expiries.")
    current = Option(
        ticker, expiration_date.replace("-", ""), strike, right, exchange="SMART", currency="USD"
    )
    [qualified] = await _ib.qualifyContractsAsync(current)
    if not isinstance(qualified, Contract):
        raise ChainError("TWS could not find the option you hold.")
    for c in contracts:
        c.exchange = "SMART"
    tickers = await _ib.reqTickersAsync(qualified, *contracts)
    return RollQuotes(
        current=_to_quote(tickers[0]),
        candidates=[
            (
                date.fromisoformat(c.lastTradeDateOrContractMonth[:8]).isoformat(),
                c.strike,
                _to_quote(t),
            )
            for c, t in zip(contracts, tickers[1:])
        ],
    )


async def fetch_roll_quotes(
    ticker: str, expiration_date: str, strike: float, option_type: str, today: date
) -> RollQuotes:
    """Prices for the held option and for a few later ones it could be rolled into."""
    if not await ensure_connected():
        raise ChainError("TWS is not connected. Open it, then try again.")
    try:
        return await asyncio.wait_for(
            _roll_quotes(ticker, expiration_date, strike, option_type, today), _CHAIN_TIMEOUT
        )
    except ChainError:
        raise
    except Exception as exc:
        logger.warning("IBKR roll lookup failed for {} {}: {}", ticker, strike, exc)
        raise ChainError("TWS did not answer. Try again in a moment.") from exc
