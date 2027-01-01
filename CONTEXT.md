# Folio

A personal portfolio tracker: stock holdings and option trades, with live pricing and derived P&L.

## Language

**Direction**:
Whether an option trade was opened as the buyer (`long`) or the seller (`short`) of the contract. Determines the sign of `pl_open`: a `long` position profits as the option's price rises; a `short` position profits as it falls (the seller collects premium up front and profits as it decays or the option is bought back cheaper).
_Avoid_: Buy/sell, side, position type (buy/sell describes the one-time trade action, not the ongoing economic exposure — a trade is entered once but the position's direction persists until closed).

**Entry price**:
The premium per contract at trade entry — the price paid for a `long` position, or the price received for a `short` position. Always a positive number; `direction` carries the sign, not `entry_price`.

**Entry value**:
`contracts × entry_price × 100`. For `long`, this is the cost basis (debit paid). For `short`, this is the premium collected (credit received) — the maximum possible profit on the position.

**Contracts**:
The number of option contracts in a trade, always a positive magnitude. Direction of exposure comes from `direction`, not from the sign of `contracts`.

**Status**:
Where an option trade stands: `open`, `closed` (bought or sold back), `expired` or `assigned`. Only open trades are priced live. A closed trade is valued at its close price; an expired or assigned option is valued at 0.

**Origin**:
The person the trade idea came from, usually Sunil, Adam or Bang.

**Missing price**:
No usable quote for a ticker or contract. Price and everything derived from it are blank (`n/a`), never `0`.

**Buy price**:
The premium from the first sale (or purchase) of a position, in total dollars. It stays the same through rolls.

**Roll credit**:
The net cash of all rolls after the first trade, including the latest premium and any assigned shares. Negative if money was paid.

**Roll**:
Ending the current leg and selling a new option in the same trade. Either _not assigned_ (the old option is bought back) or _assigned_ (shares bought at the strike are sold).
