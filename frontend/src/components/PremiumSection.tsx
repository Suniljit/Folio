import { useEffect, useState } from "react";
import { getPremium } from "../api";
import { fmtPL, plClass } from "../format";
import type { PremiumResponse } from "../types";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

const REFRESH_INTERVAL_MS = 30_000;

const headerClass =
  "h-auto px-3 py-3.5 text-right text-[11px] tracking-[0.04em] uppercase text-muted-foreground first:pl-5 first:text-left last:pr-5";

const cellClass = "cell-computed px-3 py-2 text-right last:pr-5";

function monthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(year, m - 1).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

function PremiumRow({
  label,
  tickers,
  values,
  total,
  strong,
}: {
  label: string;
  tickers: string[];
  values: Record<string, number>;
  total: number;
  strong?: boolean;
}) {
  return (
    <TableRow
      className={`border-b-[var(--row-separator)] hover:bg-transparent ${strong ? "font-semibold" : ""}`}
    >
      <TableCell className="py-2 pr-3 pl-5">{label}</TableCell>
      {tickers.map((ticker) => {
        const value = values[ticker];
        return (
          <TableCell
            key={ticker}
            className={`${cellClass} ${value === undefined ? "" : plClass(value)}`}
          >
            {value === undefined ? "-" : fmtPL(value)}
          </TableCell>
        );
      })}
      <TableCell className={`${cellClass} ${plClass(total)}`}>{fmtPL(total)}</TableCell>
    </TableRow>
  );
}

export function PremiumSection() {
  const [data, setData] = useState<PremiumResponse | null>(null);
  const [failed, setFailed] = useState(false);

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

  return (
    <div className="dashboard-section">
      <span className="dashboard-section-label">Premium income by month and ticker</span>
      {failed && <span className="refresh-caption">Could not load premium income.</span>}
      {data && (
        <>
          <div className="holdings-panel">
            <Table>
              <TableHeader>
                <TableRow className="border-b-[var(--color-table-header-border)] hover:bg-transparent">
                  {["Month", ...data.tickers, "Total"].map((label) => (
                    <TableHead key={label} className={headerClass}>
                      {label}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.months.map((row) => (
                  <PremiumRow
                    key={row.month}
                    label={monthLabel(row.month)}
                    tickers={data.tickers}
                    values={row.by_ticker}
                    total={row.total}
                  />
                ))}
                {hasUndated && (
                  <PremiumRow
                    label="Undated"
                    tickers={data.tickers}
                    values={data.undated}
                    total={data.undated_total}
                  />
                )}
                {data.tickers.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={2} className="cell-computed px-5 py-4">
                      No option trades yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  <PremiumRow
                    label="Total"
                    tickers={data.tickers}
                    values={data.totals_by_ticker}
                    total={data.total}
                    strong
                  />
                )}
              </TableBody>
            </Table>
          </div>
          <span className="refresh-caption">
            Premium received minus buybacks, closing costs and fees. Gains and losses on assigned
            shares are not included.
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
