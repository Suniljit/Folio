# ADR 017: Settings page and secret storage

## Status
Accepted

## Context
The IBKR connection was configured with environment variables. An app opened from a `.dmg` does not see shell variables, so someone who installs Folio could not change them. Trade import also needs a Flex Web Service token, which can read account history.

## Decision
- A Settings tab reads and writes `/api/settings/ibkr`.
- Host, port, client ID and Flex query ID are stored in `settings.json` next to the database (mode 600).
- The Flex token is stored only in the OS credential store through `keyring` (the macOS Keychain). The API accepts it and reports whether one is saved, but never returns it. If no credential store is available it is not saved; there is no plaintext fallback.
- The backend has no login and listens on 127.0.0.1, so it accepts only `127.0.0.1` and `localhost` as host names (blocks DNS rebinding), and validation errors no longer echo submitted values.

## Consequences
- Other programs running as the same user can still call the local API, as they can already read `portfolio.db`. They cannot read the token back through it.
- macOS may ask to allow Keychain access again after the app is rebuilt, because the build is not code signed.
- The database itself is not encrypted.

## Trade import
TWS API executions only cover the current day (up to 7 days with the TWS Trade Log), so import uses the Flex Web Service, which serves up to 365 days per request. The preview is held in memory and only the ticked rows are saved. `ibkr_imports` records the execution ids behind each trade so a later import adds nothing twice.

## Shares (added 2027-01-02)
- The same statement's Open Positions section gives current holdings. Ticked rows replace the holding's shares and average price; IBKR's cost basis includes commissions, so fees become 0.
- Share executions are kept in `stock_transactions`, once each by execution id. They are a record only: holdings are not worked out from them, so typed holdings and history never overwrite each other.
- "Sync" re-reads from the previous start date (and no later than the oldest unfinished imported trade) instead of only the days since the last sync, because matching a close needs the opening executions. Already imported rows are recognised and hidden.
