import { useEffect, useState } from "react";
import { getResults } from "../api";
import { fmtPct, fmtPL, plClass } from "../format";
import { ProfitChart } from "./ProfitChart";
import type { ResultGroup, ResultsResponse } from "../types";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

const REFRESH_INTERVAL_MS = 30_000;

const VIEWS = [
  { id: "by_month", label: "Month" },
  { id: "by_ticker", label: "Ticker" },
  { id: "by_origin", label: "Origin" },
  { id: "by_delta", label: "Delta at entry" },
] as const;

const headerClass =
  "h-auto px-3 py-3.5 text-right text-xs font-medium text-muted-foreground first:pl-5 first:text-left last:pr-5";

const cellClass = "cell-computed px-3 py-2 text-right last:pr-5";

function monthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(year, m - 1).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

function ResultRow({
  label,
  group,
  strong,
}: {
  label: string;
  group: ResultGroup;
  strong?: boolean;
}) {
  return (
    <TableRow
      className={`border-b-[var(--row-separator)] hover:bg-transparent ${strong ? "font-semibold" : ""}`}
    >
      <TableCell className="py-2 pr-3 pl-5">{label}</TableCell>
      <TableCell className={cellClass}>
        {group.wins} of {group.trades}
      </TableCell>
      <TableCell className={`${cellClass} ${plClass(group.pl)}`}>{fmtPL(group.pl)}</TableCell>
      <TableCell className={`${cellClass} ${plClass(group.return_per_month)}`}>
        {fmtPct(group.return_per_month)}
      </TableCell>
    </TableRow>
  );
}

export function ResultsSection() {
  const [data, setData] = useState<ResultsResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>("by_month");

  useEffect(() => {
    let active = true;
    const load = () =>
      getResults().then(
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

  const heading = VIEWS.find((v) => v.id === view)!.label;

  return (
    <div className="dashboard-section">
      <h2 className="dashboard-section-label">Finished trades</h2>
      {failed && <span className="refresh-caption">Could not load finished trades.</span>}
      {data && (
        <>
          {data.total.trades > 0 && <ProfitChart results={data} />}
          <div className="trade-filters" role="group" aria-label="Group results by">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                className={`trade-filter ${view === v.id ? "active" : ""}`}
                aria-pressed={view === v.id}
                onClick={() => setView(v.id)}
              >
                By {v.label.toLowerCase()}
              </button>
            ))}
          </div>
          <div className="holdings-panel">
            <Table>
              <TableHeader>
                <TableRow className="border-b-[var(--color-line-strong)] hover:bg-transparent">
                  {[heading, "Won", "Profit/loss", "Return per month"].map((label) => (
                    <TableHead key={label} className={headerClass}>
                      {label}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data[view].map((group) => (
                  <ResultRow
                    key={group.label}
                    label={view === "by_month" ? monthLabel(group.label) : group.label}
                    group={group}
                  />
                ))}
                {data.total.trades === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={4} className="cell-computed px-5 py-4">
                      No finished trades yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  <ResultRow label="Total" group={data.total} strong />
                )}
              </TableBody>
            </Table>
          </div>
          <span className="refresh-caption">
            Closed, expired and assigned trades, after fees, in the month each one finished.
          </span>
          {data.total.unsold > 0 && (
            <span className="refresh-caption">
              {data.total.unsold} assigned {data.total.unsold === 1 ? "put has" : "puts have"} no
              share sale price, so only the premium is counted. Edit the trade to add it.
            </span>
          )}
        </>
      )}
    </div>
  );
}
