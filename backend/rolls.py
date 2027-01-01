"""Money arithmetic for rolled option trades."""

from dataclasses import dataclass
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
    return movements
