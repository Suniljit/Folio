"""Download trade history and open positions with IBKR's Flex Web Service and parse it.

The token travels in the query string, so URLs and exception texts from httpx are
never logged or passed on.
"""

import asyncio
import logging
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from datetime import date, timedelta

import httpx

_BASE = "https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService"
_HEADERS = {"User-Agent": "Folio/1.0"}
_MAX_DAYS = 365
_PAUSE = 6.5  # IBKR allows 10 requests a minute per token
_ATTEMPTS = 8
# Codes that mean "try again shortly".
_RETRY = {"1001", "1004", "1005", "1006", "1007", "1008", "1009", "1018", "1019", "1021"}
_MESSAGES = {
    "1012": "The Flex token has expired. Generate a new one in Client Portal and save it.",
    "1013": "IBKR refused this computer's IP address. Check the token's IP restriction.",
    "1014": "IBKR does not recognise the Flex query ID.",
    "1015": "IBKR says the Flex token is invalid.",
    "1018": "Too many requests to IBKR. Wait a few minutes and try again.",
    "1025": "IBKR has locked the token after too many failed attempts. Try again later.",
}

logging.getLogger("httpx").setLevel(logging.WARNING)


class FlexError(Exception):
    pass


@dataclass(frozen=True)
class Execution:
    id: str
    asset: str  # "OPT" or "STK"
    ticker: str  # the underlying, for options
    currency: str
    buy: bool
    opening: bool
    quantity: float  # always positive
    price: float
    commission: float  # positive is a cost
    date: str  # ISO
    time: str
    codes: frozenset[str]
    put_call: str = ""  # "put" or "call"
    strike: float = 0.0
    expiry: str = ""
    multiplier: float = 1.0


@dataclass(frozen=True)
class Position:
    """A stock held at the end of the statement."""

    ticker: str
    name: str
    currency: str
    quantity: float  # negative when short
    cost_price: float  # average cost per share, commissions included


@dataclass(frozen=True)
class Statement:
    executions: list[Execution]
    # None when the Flex query has no Open Positions section.
    positions: list[Position] | None


def date_chunks(start: date, end: date) -> list[tuple[date, date]]:
    chunks = []
    while start <= end:
        stop = min(start + timedelta(days=_MAX_DAYS - 1), end)
        chunks.append((start, stop))
        start = stop + timedelta(days=1)
    return chunks


def _iso(raw: str) -> str:
    raw = raw.split(";")[0].split(",")[0].strip()
    if len(raw) == 8 and raw.isdigit():
        raw = f"{raw[:4]}-{raw[4:6]}-{raw[6:]}"
    try:
        return date.fromisoformat(raw).isoformat()
    except ValueError:
        raise FlexError("Set the Flex query's date format to yyyyMMdd.") from None


def _parse_xml(xml: str) -> ET.Element:
    try:
        return ET.fromstring(xml)
    except ET.ParseError:
        raise FlexError("Set the Flex query's format to XML.") from None


def parse_positions(xml: str) -> list[Position] | None:
    root = _parse_xml(xml)
    if root.find(".//OpenPositions") is None:
        return None
    rows = [r.attrib for r in root.iterfind(".//OpenPositions/OpenPosition")]
    rows = [r for r in rows if r.get("assetCategory") == "STK"]
    # A query can report a total per stock, each lot, or both.
    summaries = [r for r in rows if r.get("levelOfDetail", "SUMMARY") == "SUMMARY"]
    held: dict[tuple[str, str], tuple[str, float, float]] = {}
    for row in summaries or rows:
        try:
            key = (row["symbol"], row["currency"])
            quantity = float(row["position"])
            cost = float(row["costBasisPrice"]) * quantity
        except (KeyError, ValueError) as exc:
            raise FlexError(
                f"The Flex query is missing a position field ({exc}). "
                "Select all Open Positions fields."
            ) from None
        # Several accounts or lots of one stock add up.
        name, total, total_cost = held.get(key, (row.get("description", ""), 0.0, 0.0))
        held[key] = (name, total + quantity, total_cost + cost)
    return [
        Position(ticker, name, currency, quantity, cost / quantity)
        for (ticker, currency), (name, quantity, cost) in held.items()
        if quantity
    ]


def parse_statement(xml: str) -> list[Execution]:
    root = _parse_xml(xml)
    if root.find(".//Trades") is None:
        raise FlexError("The Flex query has no Trades section. Add it in Client Portal.")

    rows = [r.attrib for r in root.iterfind(".//Trades/Trade")]
    cancelled = {
        r.get(key)
        for r in rows
        if "Ca" in r.get("notes", "").split(";")
        for key in ("origTradeID", "origTransactionID")
        if r.get(key)
    }
    executions = []
    for row in rows:
        codes = frozenset(filter(None, row.get("notes", "").split(";")))
        if row.get("assetCategory") not in ("OPT", "STK"):
            continue
        if row.get("levelOfDetail", "EXECUTION") != "EXECUTION":
            continue
        if "Ca" in codes or {row.get("tradeID"), row.get("transactionID")} & cancelled:
            continue
        try:
            option = row["assetCategory"] == "OPT"
            executions.append(
                Execution(
                    id=row.get("transactionID") or row["tradeID"],
                    asset=row["assetCategory"],
                    ticker=row["underlyingSymbol"] if option else row["symbol"],
                    currency=row["currency"],
                    buy=row["buySell"].startswith("BUY"),
                    opening=row.get("openCloseIndicator", "").startswith("O"),
                    quantity=abs(float(row["quantity"])),
                    price=float(row["tradePrice"]),
                    commission=-float(row.get("ibCommission") or 0),
                    date=_iso(row["tradeDate"]),
                    time=row.get("dateTime", ""),
                    codes=codes,
                    put_call={"P": "put", "C": "call"}[row["putCall"]] if option else "",
                    strike=float(row["strike"]) if option else 0.0,
                    expiry=_iso(row["expiry"]) if option else "",
                    multiplier=float(row["multiplier"]) if option else 1.0,
                )
            )
        except (KeyError, ValueError) as exc:
            raise FlexError(
                f"The Flex query is missing a trade field ({exc}). Select all Trades fields."
            ) from None
    return executions


def _error(root: ET.Element) -> FlexError:
    code = root.findtext("ErrorCode", "")
    message = _MESSAGES.get(code) or root.findtext("ErrorMessage") or "IBKR rejected the request."
    return FlexError(message)


async def _call(client: httpx.AsyncClient, path: str, params: dict[str, str]) -> str:
    """One Flex request, repeated while IBKR says the statement is not ready."""
    for attempt in range(_ATTEMPTS):
        try:
            response = await client.get(f"{_BASE}/{path}", params=params)
            response.raise_for_status()
        except httpx.HTTPError:
            raise FlexError("Could not reach IBKR. Check the internet connection.") from None
        text = response.text
        if "<FlexStatementResponse" not in text[:300]:
            return text
        root = ET.fromstring(text)
        if root.findtext("Status") == "Success":
            return text
        if root.findtext("ErrorCode") not in _RETRY or attempt == _ATTEMPTS - 1:
            raise _error(root)
        await asyncio.sleep(_PAUSE)
    raise FlexError("IBKR did not return the statement.")


async def fetch_statement(token: str, query_id: str, start: date, end: date) -> Statement:
    """Every execution from start to end, and the positions held at the end."""
    positions: list[Position] | None = None
    executions: dict[str, Execution] = {}
    async with httpx.AsyncClient(timeout=60, headers=_HEADERS) as client:
        for number, (first, last) in enumerate(date_chunks(start, end)):
            if number:
                await asyncio.sleep(_PAUSE * 2)
            sent = await _call(
                client,
                "SendRequest",
                {
                    "t": token,
                    "q": query_id,
                    "v": "3",
                    "fd": first.strftime("%Y%m%d"),
                    "td": last.strftime("%Y%m%d"),
                },
            )
            reference = ET.fromstring(sent).findtext("ReferenceCode")
            if not reference:
                raise FlexError("IBKR did not return a reference code.")
            await asyncio.sleep(2)
            statement = await _call(client, "GetStatement", {"t": token, "q": reference, "v": "3"})
            executions.update({e.id: e for e in parse_statement(statement)})
            # The last chunk ends latest, so its positions are the current ones.
            positions = parse_positions(statement)
    return Statement(list(executions.values()), positions)
