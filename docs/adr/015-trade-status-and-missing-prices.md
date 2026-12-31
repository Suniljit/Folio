# ADR 015: Trade status and missing prices

**Status:** Accepted

## Context

A failed price lookup was treated as a price of 0, so a short option showed its full premium as profit. Finished trades had no state and stayed in the list forever.

## Decision

- A missing price is `null` from the API, as is every value derived from it. Holdings totals cover priced holdings only and report how many were left out.
- Option trades have a `status` (`open`, `closed`, `expired`, `assigned`), an optional `close_date`, and a `close_price` that is required for closed trades. The P/L formulas are unchanged; only the price fed into them depends on status.
- `rolls_credit` may be negative, for a roll that cost money.
- The add form now pre-fills a cash-secured put, including direction. This replaces ADR 012's "no default" rule for direction, at the user's request.

## Consequences

Existing trades migrate as `open`. Expired ones show "past expiry" until their status is updated. Assigned puts do not yet create a stock holding.
