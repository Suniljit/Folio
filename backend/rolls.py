"""Money arithmetic for rolled option trades."""

from dataclasses import dataclass
from datetime import date
from typing import Literal

from backend.models import OptionRoll, OptionTrade


@dataclass(frozen=True)
class CashMovement:
    """Cash in (positive) or out (negative), in dollars, on one day.

    "shares" is the gain or loss on assigned shares; every other kind is premium.
    """

    date: str
    kind: Literal["open", "buyback", "sale", "shares", "close"]
    amount: float
    fees: float = 0.0


def _dollars(per_share: float, contracts: float) -> float:
    return round(per_share * 100 * contracts, 2)


def roll_movements(roll: OptionRoll) -> list[CashMovement]:
    """A roll's cash movements. Its fees sit on the new sale, so they count once."""
    movements: list[CashMovement] = []
    if roll.assigned:
        assert roll.share_sale_price is not None
        gain = _dollars(roll.share_sale_price - roll.old_strike, roll.contracts)
        movements.append(CashMovement(roll.roll_date, "shares", gain))
    else:
        assert roll.buyback_price is not None
        cost = _dollars(roll.buyback_price, roll.contracts)
        movements.append(CashMovement(roll.roll_date, "buyback", -cost))
    premium = _dollars(roll.new_premium, roll.contracts)
    movements.append(CashMovement(roll.roll_date, "sale", premium, roll.fees))
    return movements


def roll_net(roll: OptionRoll) -> float:
    """Cash from a roll before fees."""
    return round(sum(m.amount for m in roll_movements(roll)), 2)


def share_gain(trade: OptionTrade) -> float:
    """Made or lost selling the shares an assigned put delivered at the strike."""
    if trade.status != "assigned" or trade.share_sale_price is None:
        return 0.0
    return _dollars(trade.share_sale_price - trade.strike, trade.contracts)


def cash_movements(trade: OptionTrade, rolls: list[OptionRoll]) -> list[CashMovement]:
    """Every dated cash movement of a trade, oldest first.

    trade.rolls_credit is left out: it was typed in by hand and has no date.
    trade.fees sit on the opening movement.
    """
    sign = 1 if trade.direction == "short" else -1
    movements = [CashMovement(trade.open_date, "open", sign * trade.buy_price, trade.fees)]
    for roll in rolls:
        movements.extend(roll_movements(roll))
    if trade.status == "closed" and trade.close_price is not None:
        cost = _dollars(trade.close_price, trade.contracts)
        date = trade.close_date or trade.expiration_date
        movements.append(CashMovement(date, "close", -sign * cost))
    if trade.status == "assigned" and trade.share_sale_price is not None:
        movements.append(CashMovement(end_date(trade), "shares", share_gain(trade)))
    return movements


def finished_pl(trade: OptionTrade, rolls: list[OptionRoll]) -> float:
    """P/L of a trade that is no longer open: all its cash, less all its fees.

    The same figure as the trade's total P/L. An assigned put includes the gain or
    loss on the shares only once their sale price is entered (or typed in as roll
    credit, on older trades).
    """
    cash = sum(m.amount - m.fees for m in cash_movements(trade, rolls))
    return round(cash + trade.rolls_credit, 2)


def end_date(trade: OptionTrade) -> str:
    return trade.close_date or trade.expiration_date


def capital_months(trade: OptionTrade) -> float | None:
    """Buying power times the months (of 30 days) it was tied up, at least a day."""
    try:
        days = (date.fromisoformat(end_date(trade)) - date.fromisoformat(trade.open_date)).days
    except ValueError:
        return None
    if trade.buying_power <= 0:
        return None
    return trade.buying_power * max(days, 1) / 30
