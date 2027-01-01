# ADR 016: Option rolls as records

**Status:** Accepted

## Context

A roll was captured only as a hand-calculated total in `rolls_credit`, so nothing said when money moved or whether shares were assigned.

## Decision

- Each roll of a sold option is a row in `option_rolls`, either not assigned (buyback price and new sale price) or assigned (stock sale price and new sale price; shares are bought at the old strike).
- Recording a roll moves the trade's strike, expiration and entry price to the new leg. The roll keeps the old values, so the latest roll can be undone.
- Roll credit and fees in the P/L formula are the trade's own `rolls_credit` and `fees` plus the recorded rolls. The trade's own values are for amounts not recorded as rolls, including all data from before this change.

## Consequences

Existing trades are unchanged and have no roll history. Recording a past roll on one would count it twice unless its amount is first removed from `rolls_credit`. Assignment without a new sale is not covered.
