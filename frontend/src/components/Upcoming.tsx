import { useContext } from "react";
import { EventsContext } from "../events";
import { fmtUSDWhole } from "../format";
import { localDate, localToday } from "../lib/utils";
import { contractName, shortDate } from "../trades";
import type { Holding, OptionTrade } from "../types";

const WEEKS = 6;
const DAYS_AHEAD = 45;
const MOST_ITEMS = 8;

const parse = (iso: string) => new Date(`${iso}T00:00:00`);

function addDays(iso: string, days: number): string {
  const day = parse(iso);
  day.setDate(day.getDate() + days);
  return localDate(day);
}

const monday = (iso: string) => addDays(iso, -((parse(iso).getDay() + 6) % 7));

/** Buying power of open trades, by the week each expires. Past expiry counts as this week. */
export function CashTiedUp({ trades }: { trades: OptionTrade[] }) {
  const first = monday(localToday());
  const starts = Array.from({ length: WEEKS }, (_, i) => addDays(first, 7 * i));
  const amounts = new Array<number>(WEEKS).fill(0);
  let later = 0;
  for (const t of trades) {
    const week = monday(t.expiration_date);
    const index = week < first ? 0 : starts.indexOf(week);
    if (index === -1) later += t.buying_power;
    else amounts[index] += t.buying_power;
  }
  // Weeks after the last one in use are left off.
  const used = later > 0 ? WEEKS : amounts.findLastIndex((a) => a > 0) + 1;
  const rows = starts.slice(0, used).map((start, i) => ({
    label: shortDate(start),
    value: amounts[i],
  }));
  if (later > 0) rows.push({ label: "Later", value: later });
  const largest = Math.max(...rows.map((row) => row.value), 1);
  const total = trades.reduce((sum, t) => sum + t.buying_power, 0);

  return (
    <section className="dashboard-section">
      <h2 className="dashboard-section-label">Cash tied up, by expiry week</h2>
      <div className="holdings-panel">
        {rows.length === 0 ? (
          <p className="refresh-caption px-4 py-4">No open trades.</p>
        ) : (
          <ul className="bar-list" aria-label="Cash tied up by expiry week">
            {rows.map((row) => (
              <li key={row.label}>
                <span>{row.label}</span>
                <span aria-hidden="true">
                  <span className="bar" style={{ width: `${(row.value / largest) * 100}%` }} />
                </span>
                <span>{fmtUSDWhole(row.value)}</span>
              </li>
            ))}
            <li className="font-semibold">
              <span>Total</span>
              <span />
              <span>{fmtUSDWhole(total)}</span>
            </li>
          </ul>
        )}
      </div>
    </section>
  );
}

interface Item {
  date: string;
  text: string;
  /** Set for an expiry, which opens its trade. */
  clientKey?: string;
}

interface ComingUpProps {
  holdings: Holding[];
  trades: OptionTrade[];
  onOpenTrade: (clientKey: string) => void;
}

/** Expiries, earnings and ex-dividend dates for what is held or open. */
export function ComingUp({ holdings, trades, onOpenTrade }: ComingUpProps) {
  const events = useContext(EventsContext);
  const last = addDays(localToday(), DAYS_AHEAD);

  const items: Item[] = trades
    .filter((t) => t.remaining_dte >= 0)
    .map((t) => ({
      date: t.expiration_date,
      text: `${contractName(t)} expires`,
      clientKey: t.clientKey,
    }));

  const tickers = new Set([...holdings, ...trades].map((row) => row.ticker.toUpperCase()));
  for (const ticker of tickers) {
    const found = events[ticker];
    const shares = holdings
      .filter((h) => h.ticker.toUpperCase() === ticker)
      .reduce((sum, h) => sum + h.shares_owned, 0);
    const held = shares > 0 ? ` (you hold ${shares})` : "";
    if (found?.earnings_date) {
      const estimate = found.earnings_estimated ? " (est.)" : "";
      items.push({ date: found.earnings_date, text: `${ticker} earnings${estimate}${held}` });
    }
    if (found?.ex_dividend_date) {
      items.push({ date: found.ex_dividend_date, text: `${ticker} ex-dividend${held}` });
    }
  }

  const coming = items
    .filter((item) => item.date <= last)
    .sort((a, b) => a.date.localeCompare(b.date) || a.text.localeCompare(b.text));
  const more = coming.length - MOST_ITEMS;

  return (
    <section className="dashboard-section">
      <h2 className="dashboard-section-label">Coming up</h2>
      <div className="holdings-panel">
        {coming.length === 0 ? (
          <p className="refresh-caption px-4 py-4">Nothing in the next {DAYS_AHEAD} days.</p>
        ) : (
          <ul className="coming-list">
            {coming.slice(0, MOST_ITEMS).map((item) => (
              <li key={`${item.date} ${item.clientKey ?? item.text}`}>
                <b>{shortDate(item.date)}</b>
                {item.clientKey ? (
                  <button type="button" onClick={() => onOpenTrade(item.clientKey!)}>
                    {item.text}
                  </button>
                ) : (
                  <span>{item.text}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {more > 0 && <span className="refresh-caption">And {more} more after these.</span>}
    </section>
  );
}
