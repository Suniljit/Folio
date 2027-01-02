# IBKR TWS Setup for Options Pricing

Folio fetches live options mark prices from Interactive Brokers via a local socket connection to Trader Workstation (TWS). TWS must be running and logged in on the same Mac as the Folio backend whenever you want fresh options prices. This doc covers the one-time setup and what to expect day to day. The architectural rationale is in [ADR 011](adr/011-ibkr-options-pricing.md).

## One-time setup

1. **Install and log in to TWS** on your Mac (native Apple Silicon/Intel build), using either your live or paper trading account.

2. **Enable API access.** In TWS: `Global Configuration → API → Settings`
   - Check **"Enable ActiveX and Socket Clients"**.
   - Leave **"Read-Only API"** checked — Folio only reads market data and never places trades.
   - If prompted for a trusted IP list, add `127.0.0.1`.

3. **Confirm the port.** TWS listens on different ports depending on account type:

   | Client | Live | Paper |
   |---|---|---|
   | TWS | 7496 | 7497 |
   | IB Gateway | 4001 | 4002 |

   Folio defaults to port `7496` (TWS live). If you trade paper or use IB Gateway instead, set the port in Folio's Settings tab to match (see Configuration below).

4. **Confirm your options market-data subscription.** Real-time OPRA (US options) quotes require:
   - A market-data subscription on your account (`Account Management → Market Data Subscriptions`).
   - The **Market Data API Acknowledgement** form signed (also under Account Management) — without it, API requests for options quotes fail even if you're subscribed in the TWS UI.

## Configuration

Open the **Settings** tab in Folio and set the host, port and client ID. Changes apply on the next price refresh, with no restart.

| Setting | Default | Purpose |
|---|---|---|
| Host | `127.0.0.1` | Host TWS/Gateway is listening on |
| Port | `7496` | See the table above |
| Client ID | `17` | Each API client connected to the same TWS needs a distinct ID |

The values are saved in `settings.json` next to `portfolio.db`. The `FOLIO_IBKR_HOST`, `FOLIO_IBKR_PORT` and `FOLIO_IBKR_CLIENT_ID` environment variables still work as defaults until you save from the Settings tab.

## Day-to-day behavior

- TWS **auto-logs-off periodically** (by default, around 11:45pm ET daily, and after a period of client inactivity depending on your settings). While TWS is closed or logged out, Folio's Options tab will show an "IBKR not connected" banner and options prices will read `0.0` until TWS is reopened and logged back in — this is expected, not a bug.
- Prices are cached for 30 seconds per contract, so reopening the app or switching tabs won't trigger a fresh IBKR round-trip on every render.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| "IBKR not connected" banner, always shown | TWS isn't running, "Enable ActiveX and Socket Clients" isn't checked, or the port in Folio's Settings tab doesn't match TWS's actual port (check live vs. paper) |
| Connects, but prices are always `0.0` | Contract couldn't be qualified — check that ticker/strike/expiration/option type exactly match a listed contract |
| Connects, but errors mention market data permissions | OPRA options subscription not active, or the Market Data API Acknowledgement form hasn't been signed in Account Management |
| Works, then stops later in the day | TWS auto-logged off — reopen and log back in |
| TWS pops up "An API client is attempting to send a request that needs API write access" | Expected on first connect if you've previously clicked through it — Folio connects read-only (it never places or manages orders) and should not need write access. If this recurs, confirm you're on an up-to-date `ib_async` version and that no other write-requiring API client shares your client ID |

---

# Syncing trades and shares (Flex Web Service)

Sync reads your history through IBKR's Flex Web Service. TWS does not need to be running.

## One-time setup

1. In Client Portal, open **Performance & Reports → Flex Queries**.
2. Create an **Activity Flex Query**. Add the **Trades** section at the **Execution** level, select all its fields, add the **Open Positions** section at the **Summary** level with all its fields, set the format to **XML** and the date format to **yyyyMMdd**. Note the **Query ID**.
3. On the same page, open **Flex Web Service Configuration**, turn it on and generate a token. The default expiry is short (6 hours), so pick a longer one. Generating a new token cancels the old one.
4. Enter the token and query ID in Folio's **Settings** tab. The token is stored in the macOS Keychain.

## Syncing

Click **Sync with IBKR** on the Options or Stocks tab. Folio asks IBKR straight away and lists what is new. Nothing is saved until you click **Import**. A copy of your data is saved first.

- Trades are available up to yesterday, and back to 1 January four years ago at most. Each request covers up to 365 days, so Folio asks once per year of history.
- The first sync starts on 1 January of last year. Later syncs start from the same date as the last one, and no later than the opening of any imported trade that is still open. To go further back, change **Trades from** and click **Fetch trades**.
- Start early enough to include the opening of every position, otherwise its closing trade is left out and listed as a warning.

### Option trades

- Each new trade has its own **Origin**. The choice at the top sets all of them.
- A buyback and a new sale of the same kind and size on the same day become one rolled trade. An assigned put whose shares are sold on the day the next put is sold becomes an assigned roll.
- Buying power is filled in as strike × 100 × contracts, and strategy from the type and direction. Edit them afterwards if needed.
- Syncing again adds only what is new. Updating an imported trade keeps its origin, strategy and buying power but replaces its prices, fees, rolls and roll credit.
- Rows marked "May already be in Folio" match a trade you typed in, and are left unticked.
- Only USD options on 100 shares are imported.

### Shares you hold

- Comes from **Open Positions**. A new ticker is added; a changed one has its shares and average price replaced. IBKR's average price already includes commissions, so fees are set to 0. The company name you typed is kept.
- A holding that IBKR does not have is listed unticked. Tick it to remove it from Folio.
- A ticker with more than one row in Folio is left alone.
- IBKR lowers the cost of shares from an assigned put by the premium received. Folio also counts that premium in the option's P/L, so while you hold those shares the two screens both include it.
- Only USD shares you own (not sold short) with tickers of 1 to 5 letters are imported.

### Share buys and sales

Every purchase and sale of shares, including assignments, is added to **Purchase history** on the Stocks tab, once. It is a record only and does not change your holdings. An entry you typed for the same ticker, day and direction stops that day's IBKR entries from being added.
