"""Turn IBKR executions into Folio trades and rolls.

An option position is followed from its opening executions to its buyback, expiry
or assignment. A position closed and replaced the same day by another of the same
kind is one trade with a roll, as are assigned puts whose shares are sold the day
the next put is sold.
"""

import re
from dataclasses import dataclass, field, replace

from backend.ibkr_flex import Execution

_TICKER = re.compile(r"^[A-Z]{1,5}$")


@dataclass
class Leg:
    """Contracts of one option opened on one day and closed one way."""

    ticker: str
    put_call: str
    strike: float
    expiry: str
    short: bool
    contracts: float
    open_date: str
    open_price: float
    open_fees: float
    ids: set[str]
    status: str = "open"  # "closed", "expired" or "assigned"
    close_date: str = ""
    close_price: float = 0.0
    close_fees: float = 0.0


@dataclass
class Roll:
    roll_date: str
    assigned: bool
    contracts: float
    old_strike: float
    old_expiration: str
    old_premium: float
    buyback_price: float | None
    share_sale_price: float | None
    new_strike: float
    new_expiration: str
    new_premium: float
    fees: float


@dataclass
class ImportedTrade:
    ticker: str
    option_type: str
    direction: str
    open_date: str
    strike: float
    expiration_date: str
    entry_price: float
    buy_price: float
    contracts: float
    fees: float
    status: str
    close_date: str
    close_price: float | None
    execution_ids: set[str]
    share_sale_price: float | None = None
    rolls: list[Roll] = field(default_factory=list)


def _average(a: float, a_qty: float, b: float, b_qty: float) -> float:
    return (a * a_qty + b * b_qty) / (a_qty + b_qty)


def _legs(options: list[Execution]) -> tuple[list[Leg], list[str]]:
    open_legs: dict[tuple, list[Leg]] = {}
    done: list[Leg] = []
    unmatched: dict[tuple, float] = {}
    for e in sorted(options, key=lambda e: (e.date, e.time, not e.opening, e.id)):
        key = (e.ticker, e.put_call, e.strike, e.expiry)
        held = open_legs.setdefault(key, [])
        if e.opening:
            same = next(
                (x for x in held if x.open_date == e.date and x.short != e.buy),
                None,
            )
            if same:
                same.open_price = _average(same.open_price, same.contracts, e.price, e.quantity)
                same.contracts += e.quantity
                same.open_fees += e.commission
                same.ids.add(e.id)
            else:
                held.append(
                    Leg(
                        ticker=e.ticker,
                        put_call=e.put_call,
                        strike=e.strike,
                        expiry=e.expiry,
                        short=not e.buy,
                        contracts=e.quantity,
                        open_date=e.date,
                        open_price=e.price,
                        open_fees=e.commission,
                        ids={e.id},
                    )
                )
            continue

        status = "assigned" if "A" in e.codes else "expired" if "Ep" in e.codes else "closed"
        remaining = e.quantity
        for leg in list(held):
            if remaining <= 0 or leg.short != e.buy:
                continue
            take = min(leg.contracts, remaining)
            share = take / leg.contracts
            part = replace(
                leg,
                contracts=take,
                open_fees=leg.open_fees * share,
                ids=leg.ids | {e.id},
                status=status,
                close_date=e.date,
                close_price=e.price,
                close_fees=e.commission * take / e.quantity,
            )
            if take == leg.contracts:
                held.remove(leg)
            else:
                leg.contracts -= take
                leg.open_fees *= 1 - share
            remaining -= take
            done.append(part)
        if remaining > 0:
            unmatched[key] = unmatched.get(key, 0) + remaining

    # Several fills closing one leg on the same day are one close.
    merged: dict[tuple, Leg] = {}
    for leg in done:
        key = (
            leg.ticker,
            leg.put_call,
            leg.strike,
            leg.expiry,
            leg.short,
            leg.open_date,
            leg.close_date,
            leg.status,
        )
        if key not in merged:
            merged[key] = leg
            continue
        m = merged[key]
        m.close_price = _average(m.close_price, m.contracts, leg.close_price, leg.contracts)
        m.open_price = _average(m.open_price, m.contracts, leg.open_price, leg.contracts)
        m.contracts += leg.contracts
        m.open_fees += leg.open_fees
        m.close_fees += leg.close_fees
        m.ids |= leg.ids

    warnings = [
        f"{ticker} {strike:g} {put_call} {expiry}: closed {qty:g} contract(s) opened before "
        "the start date, so they were left out. Import from an earlier date to include them."
        for (ticker, put_call, strike, expiry), qty in unmatched.items()
    ]
    legs = list(merged.values()) + [leg for held in open_legs.values() for leg in held]
    return sorted(legs, key=lambda x: (x.open_date, x.ticker, x.strike)), warnings


def _share_sale(leg: Leg, sales: list[Execution], used: set[str]) -> list[Execution]:
    """The first later day on which exactly the assigned shares were sold."""
    wanted = leg.contracts * 100
    days: dict[str, list[Execution]] = {}
    for s in sales:
        if s.ticker == leg.ticker and s.date >= leg.close_date and s.id not in used:
            days.setdefault(s.date, []).append(s)
    for day in sorted(days):
        if sum(s.quantity for s in days[day]) == wanted:
            return days[day]
    return []


def _sale_price(sales: list[Execution]) -> float:
    """The average price per share across a day's sales."""
    return sum(s.price * s.quantity for s in sales) / sum(s.quantity for s in sales)


def build_trades(executions: list[Execution]) -> tuple[list[ImportedTrade], list[str]]:
    options, warnings, skipped = [], [], set()
    for e in executions:
        if e.asset != "OPT":
            continue
        if e.currency != "USD" or e.multiplier != 100 or not _TICKER.match(e.ticker):
            skipped.add(e.ticker)
            continue
        options.append(e)
    if skipped:
        warnings.append(
            "Left out options Folio cannot hold (not USD, not 100 shares, or an unusual "
            f"ticker): {', '.join(sorted(skipped))}."
        )
    legs, leg_warnings = _legs(options)
    warnings += leg_warnings
    sales = [e for e in executions if e.asset == "STK" and not e.buy]

    following: dict[int, tuple[int, list[Execution]]] = {}
    taken: set[int] = set()
    used_sales: set[str] = set()
    for i, old in sorted(enumerate(legs), key=lambda x: x[1].close_date):
        shares: list[Execution] = []
        if old.status == "closed":
            day = old.close_date
        elif old.status == "assigned" and old.short and old.put_call == "put":
            shares = _share_sale(old, sales, used_sales)
            if not shares:
                continue
            day = shares[0].date
        else:
            continue
        for j, new in enumerate(legs):
            if (
                j != i
                and j not in taken
                and new.open_date == day
                and (new.ticker, new.put_call, new.short, new.contracts)
                == (old.ticker, old.put_call, old.short, old.contracts)
                and (new.strike, new.expiry) != (old.strike, old.expiry)
            ):
                following[i] = (j, shares)
                taken.add(j)
                used_sales |= {s.id for s in shares}
                break

    trades = []
    for i, first in enumerate(legs):
        if i in taken:
            continue
        last, fees, ids, rolls = first, first.open_fees, set(first.ids), []
        index = i
        while index in following:
            index, shares = following[index]
            new = legs[index]
            sale_price = None
            if shares:
                sale_price = _sale_price(shares)
            rolls.append(
                Roll(
                    roll_date=new.open_date,
                    assigned=bool(shares),
                    contracts=new.contracts,
                    old_strike=last.strike,
                    old_expiration=last.expiry,
                    old_premium=last.open_price,
                    buyback_price=None if shares else last.close_price,
                    share_sale_price=sale_price,
                    new_strike=new.strike,
                    new_expiration=new.expiry,
                    new_premium=new.open_price,
                    fees=round(
                        last.close_fees + new.open_fees + sum(s.commission for s in shares), 4
                    ),
                )
            )
            ids |= new.ids | {s.id for s in shares}
            last = new
        # Assigned with no new put sold: the share sale ends the trade.
        sold_for, share_fees = None, 0.0
        if last.status == "assigned" and last.short and last.put_call == "put":
            sold = _share_sale(last, sales, used_sales)
            if sold:
                sold_for = _sale_price(sold)
                share_fees = sum(s.commission for s in sold)
                used_sales |= {s.id for s in sold}
                ids |= {s.id for s in sold}
        trades.append(
            ImportedTrade(
                ticker=first.ticker,
                option_type=first.put_call,
                direction="short" if first.short else "long",
                open_date=first.open_date,
                strike=last.strike,
                expiration_date=last.expiry,
                entry_price=round(last.open_price, 4),
                buy_price=round(first.open_price * 100 * first.contracts, 2),
                contracts=first.contracts,
                fees=round(fees + last.close_fees + share_fees, 4),
                status=last.status,
                close_date=last.close_date,
                close_price=round(last.close_price, 4) if last.status == "closed" else None,
                execution_ids=ids,
                rolls=rolls,
                share_sale_price=sold_for,
            )
        )
    return trades, warnings
