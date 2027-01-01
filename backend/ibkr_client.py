import asyncio
import math
from dataclasses import dataclass

from ib_async import IB, Contract, Option, Ticker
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


def _greek(value: float | None) -> float | None:
    # IBKR sends -2 for "not computed", and ib_async passes it through for theta.
    if value is None or not math.isfinite(value) or value == -2:
        return None
    return value


def _to_quote(t: Ticker) -> OptionQuote:
    greeks = t.modelGreeks
    if greeks is None:
        return OptionQuote(price=_resolve_price(t))
    return OptionQuote(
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
