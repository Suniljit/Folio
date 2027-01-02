# User Guide

## Installing the macOS app

1. Open the built `.dmg` (see [README.md](../README.md#macos-desktop-app) for how to build it) and drag **Folio** into Applications.
2. On first launch, macOS Gatekeeper will block the app since it isn't signed (personal-use build, no Apple Developer account). Right-click **Folio** and choose **Open**, then confirm — this is only needed once.
3. Data is stored at `~/Library/Application Support/Folio/portfolio.db`, separate from the repo-root `portfolio.db` used by the `uv run uvicorn` web path. Quitting the app also stops its backend automatically — no manual server management needed.

---

## Starting the app

```bash
uv run uvicorn backend.main:app
```

Opens at `http://localhost:8000`. This serves both the API and the built frontend — you need to have run `npm run build` in `frontend/` at least once (see [README.md](../README.md) for the full setup).

For active frontend development, run two servers instead: `uv run uvicorn backend.main:app --reload --port 8000` and, in a second terminal, `npm run dev` inside `frontend/` (opens at `http://localhost:5173`, proxying API calls to the backend).

---

## Adding a holding

1. On the **Stocks** tab, click **+ Add holding** below the table.
2. Fill in **Company**, **Ticker**, **Shares**, **Avg Price** and **Fees**, then click **Add Holding**. It is saved straight away.

Under each holding is the company's industry, from Yahoo Finance. Click it to read what the company does. A new holding or a changed ticker fills in by itself.

## Editing or deleting a holding

Click **Edit** on its row. The form also shows the holding's total cost. Change the fields and click **Save**, or click **Delete** and confirm.

---

## Light and dark

Folio starts dark. The sun or moon button in the top bar switches, and the choice is remembered.

---

## Before you add a trade

Under the New trade form, Folio shows what you collect, the cash it secures, your breakeven and, for a sold option, the premium as a return per month. Once you type a ticker it also says what you already have in it, and warns when earnings fall on or before the expiry you entered.

## Notes and delta at entry

**Why this trade** on the trade form is your own note; it shows in the trade's panel. **Delta at entry** (under More details) is the size of the delta when you sold, such as 0.25. Leave it blank when you add a trade dated today and Folio takes the current delta from TWS; that is close to your fill only if you add it soon after. Trades imported from IBKR, and older ones, have none until you type it in. A roll does not change it. On the Income tab, **By delta at entry** shows how finished trades did at each level.

## Closing an option

Click a position to open its panel.

- **Close:** enter the price per share you paid to buy it back (or sold it for), the date and any closing fees.
- **Expired:** shown on or after the expiry date. One click, with **Undo** in the message that follows.
- **Assigned:** for sold options. One click, with **Undo**. It records the result only; your holdings are not changed.

---

## Rolling an option

Click an open, sold option to open its panel, then **Roll**. All prices are per share.

- **Not assigned:** enter the option buyback price and the new option sell price.
- **Assigned** (puts only): enter the stock sell price and the new option sell price. The shares are taken as bought at the strike.

Add the new strike, expiration and fees, then **Record Roll**. The panel lists past rolls and can undo the latest one. A roll does not change **Buying Power**: it stays at the first trade's figure, so return on it stays comparable.

**Finding a strike.** With TWS open, **Find strikes** in the roll form lists expiries about one week, two weeks and a month after the current one, at your strike and the next two lower (higher for a call). Each shows its delta, the price it would sell for, the net credit (negative means the roll costs money) and the new breakeven. Net credit is for the whole position, before the new fees. Click one to fill in the form, then change any price to what you were actually filled at. A price marked * has no bid and ask at the moment, so it is an older one. Nothing is saved until you press **Record Roll**, and Folio never places an order.

A roll credit typed into a trade before rolls were recorded still counts toward its P/L, and can no longer be edited. Do not record those rolls again.

---

## Today

- **Cash collected this month:** net option premium that moved this month, as on the Income tab, with last month below.
- **Open options P/L** and **Stock value:** your open options and your shares, with the day's move on the shares.
- **Time value still to earn:** what your sold options would still make if they decayed to nothing from here.
- **Needs action:** flagged trades, most pressing first.
- **Cash tied up:** buying power of open trades, by the week each expires. Dates are the Monday of the week.
- **Coming up:** expiries, earnings and ex-dividend dates in the next 45 days.

## Understanding the summary cards

Four totals appear above the table on the Stocks tab, and holdings are listed largest first:

| Card | Meaning |
|------|---------|
| **Market Value** | Sum of `shares × current price` across all holdings |
| **Today** | What your shares have moved since the previous close, in dollars and percent. Outside market hours it is the last trading day's move |
| **Total Cost** | Sum of `(avg price × shares) + fees` across all holdings |
| **Unrealized P/L** | Difference between Market Value and Total Cost (green = gain, red = loss) |

In the table, **Today per share** is the price move since the previous close and **Today** is that move on all your shares. Today's move counts all the shares you hold now, including any bought today. A holding with no previous close shows `n/a` and is left out of the total.

---

## Option flags and Greeks

Open option trades show time value left per share and delta. Click a position to see theta per day, breakeven and history.

| Flag | When it shows |
|------|---------------|
| **Exercise risk** | Sold option past its strike with $0.10 per share or less of time value |
| **Below / above strike** | Sold put with the stock below the strike, or sold call with it above |
| **% earned** (green) | The latest leg has made 50% of its premium within 14 days of being sold, or 80% at any time. On a rolled trade the tag says "leg", because the Of premium column counts every roll |
| **Near expiry** | 7 days or fewer left |
| **Days left** | 21 days or fewer left, before Near expiry takes over |
| **Earnings before expiry** | The company reports on or before the expiry date |

Exercise risk is red, the profit tag green and the rest amber. Today also warns you when IBKR is not connected, since profit and exercise risk cannot be checked then.

You can change the percentages and days under **Needs action rules** on the Settings tab. Set the days-left reminder to 0 to turn it off.

An open sold option also shows **Still to earn** under **Worth holding?**: its time value in dollars, and that amount as a return per month on the buying power. Money past the strike is not counted.

**Test connection** on the Settings tab tries the host, port and client ID in the form before you save them.

Delta and theta come from IBKR, so they are blank when TWS is not running. Outside market hours the option price can be the previous close, which makes extrinsic value an estimate.

---

## Earnings and ex-dividend dates

The next earnings and ex-dividend dates show under each open option and each stock holding, and in the side panel of an open option. On an option, a date on or before expiry is highlighted. "(est.)" means the company has not confirmed the earnings date yet.

The dates come from Yahoo Finance. An ex-dividend date usually appears only after the company has declared the dividend, so no date does not mean no dividend is coming. In the side panel, "none announced" means Yahoo has no upcoming date, and "n/a" means the lookup failed. Check the company's own announcement before acting on a date.

## Finished trades

On the left at the top of the Income tab, this adds up your finished trades (closed, expired or assigned) by month, ticker or origin.

Above the table, a line shows your running profit as trades finished (point at it to read a day), and under it the average win, average loss and average days held. It shows whether one bad trade has undone many good ones.

- **Profit/loss:** the same figure as each trade's total P/L, counted in the month the trade finished.
- **Won:** how many of those trades made money.
- **Return per month:** profit divided by the buying power and the number of 30-day months it was tied up. A trade open for less than a day counts as one day.

When you click **Assigned** on a sold put, Folio asks what you sold the shares for. The gain or loss against the strike is part of that trade's total P/L. If you have not sold them yet, leave it blank and add it later by editing the trade (**Shares sold at**). Leave it blank too if an older trade already has the share loss in its typed roll credit, or it counts twice. An IBKR import fills it in when it finds the share sale.

## Cash collected

Beside it is the net option premium by month and by ticker, open trades included, so the two totals differ. It shows (pick a ticker to see its months): premium received, minus buybacks, closing costs and fees, counted in the month the money moved.

- Gains or losses on assigned shares are not included.
- A long option counts as money paid, so it lowers the figure.
- A roll credit typed into a trade has no date, so it appears in the **Undated** row. For a trade with one, the monthly rows can miss the premium of its latest roll while still showing the cost to close it.

## Capital and exposure by ticker

The Income tab lists each ticker you hold or have an open option trade on:

- **Shares value:** what your shares are worth now.
- **Puts if assigned:** strike x 100 x contracts for your open short puts.
- **Exposure:** shares value plus puts if assigned. Calls and long options are not included.
- **Share:** that ticker's part of your total exposure.

A ticker with no share price shows `n/a` and is left out of the total exposure.

**Exposure by industry**, below it, adds the same exposure up by the industry Yahoo Finance gives each company (a category for funds). Tickers it has nothing for are grouped under **No industry listed**.

---

## Backups

Folio copies your database by itself: each time it starts, once an hour while it runs, and just before an IBKR import. A copy is skipped if nothing has changed. It keeps the 10 newest copies and the last copy of each of the past 30 days that had a change.

The copies are in `~/Library/Application Support/Folio/backups` for the Mac app, or `backups/` beside `portfolio.db` otherwise.

To restore one: quit Folio (Cmd+Q), move `portfolio.db` somewhere safe, copy the backup you want into its place and rename it `portfolio.db`, then open Folio.

---

## Price refresh

Prices update automatically every **30 seconds**. Saving a change fetches them again straight away.

---

## Known limitations

**Missing prices.**
If a ticker or contract has no price, it shows as `n/a` and is left out of totals.

**Outside market hours.**
Prices are the last traded price, which is the prior session's close when the market is closed.

**Single currency only.**
All values are displayed in USD. International tickers (e.g. `CBA.AX`) return prices in their native currency without conversion. Mixing currencies will produce incorrect totals.

**Stocks have no trade history.**
The Stocks tab tracks current holdings only.
