import { useEffect, useState } from "react";
import { getPremium } from "../api";
import { fmtPL, plClass } from "../format";
import type { PremiumResponse } from "../types";

const REFRESH_INTERVAL_MS = 30_000;

function monthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(year, m - 1).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

interface Bar {
  label: string;
  value: number;
}

// Each bar is drawn against the largest amount in its own list; a loss is red.
function BarList({ title, rows, total }: { title: string; rows: Bar[]; total?: number }) {
  const largest = Math.max(...rows.map((row) => Math.abs(row.value)), 1);
  return (
    <div className="holdings-panel">
      <ul className="bar-list" aria-label={title}>
        {rows.map((row) => (
          <li key={row.label}>
            <span>{row.label}</span>
            <span aria-hidden="true">
              <span
                className={`bar ${row.value < 0 ? "bar-loss" : ""}`}
                style={{ width: `${(Math.abs(row.value) / largest) * 100}%` }}
              />
            </span>
            <span className={plClass(row.value)}>{fmtPL(row.value)}</span>
          </li>
        ))}
        {total !== undefined && (
          <li className="font-semibold">
            <span>Total</span>
            <span />
            <span className={plClass(total)}>{fmtPL(total)}</span>
          </li>
        )}
      </ul>
    </div>
  );
}

export function PremiumSection() {
  const [data, setData] = useState<PremiumResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [ticker, setTicker] = useState("");

  useEffect(() => {
    let active = true;
    const load = () =>
      getPremium().then(
        (response) => {
          if (!active) return;
          setData(response);
          setFailed(false);
        },
        () => active && setFailed(true),
      );
    load();
    const interval = window.setInterval(load, REFRESH_INTERVAL_MS);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  const hasUndated = data !== null && Object.keys(data.undated).length > 0;

  // One ticker's amounts, or everything when none is picked.
  const amount = (values: Record<string, number>, total: number) =>
    ticker ? (values[ticker] ?? 0) : total;

  const months = data
    ? [
        ...data.months.map((row) => ({
          label: monthLabel(row.month),
          value: amount(row.by_ticker, row.total),
        })),
        ...(hasUndated
          ? [{ label: "Undated", value: amount(data.undated, data.undated_total) }]
          : []),
      ]
    : [];

  return (
    <div className="dashboard-section">
      <div className="flex items-center justify-between gap-3">
        <h2 className="dashboard-section-label">Cash collected</h2>
        {data && data.tickers.length > 0 && (
          <select
            aria-label="Ticker"
            className="modal-input !w-auto !py-1"
            value={ticker}
            onChange={(e) => setTicker(e.target.value)}
          >
            <option value="">All tickers</option>
            {data.tickers.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        )}
      </div>
      {failed && <span className="refresh-caption">Could not load cash collected.</span>}
      {data && data.tickers.length === 0 && (
        <span className="refresh-caption">No option trades yet.</span>
      )}
      {data && data.tickers.length > 0 && (
        <>
          <BarList
            title="Premium by month"
            rows={months}
            total={amount(data.totals_by_ticker, data.total)}
          />
          {!ticker && (
            <BarList
              title="Premium by ticker"
              rows={Object.entries(data.totals_by_ticker)
                .map(([label, value]) => ({ label, value }))
                .sort((a, b) => b.value - a.value)}
            />
          )}
          <span className="refresh-caption">
            Premium received minus buybacks, closing costs and fees, open trades included. Gains and
            losses on assigned shares are not included.
          </span>
          {hasUndated && (
            <span className="refresh-caption">
              Undated is roll credit typed into a trade. Months for those trades may look low.
            </span>
          )}
        </>
      )}
    </div>
  );
}
