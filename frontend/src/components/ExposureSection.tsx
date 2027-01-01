import { useEffect, useState } from "react";
import { getExposure } from "../api";
import { fmtUSD } from "../format";
import type { ExposureResponse } from "../types";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

const REFRESH_INTERVAL_MS = 30_000;

const columns = ["Ticker", "Shares value", "Puts if assigned", "Buying power", "Exposure", "Share"];

const headerClass =
  "h-auto whitespace-normal px-1 py-3.5 text-[11px] tracking-[0.04em] uppercase text-muted-foreground first:pl-5 last:pr-5";

function percent(share: number | null): string {
  return share === null ? "n/a" : `${(share * 100).toFixed(1)}%`;
}

export function ExposureSection() {
  const [data, setData] = useState<ExposureResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const load = () =>
      getExposure().then(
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

  return (
    <div className="dashboard-section">
      <span className="dashboard-section-label">Capital and exposure by ticker</span>
      {failed && <span className="refresh-caption">Could not load exposure.</span>}
      {data && (
        <>
          <div className="holdings-panel">
            <Table className="table-fixed">
              <TableHeader>
                <TableRow className="border-b-[var(--color-table-header-border)] hover:bg-transparent">
                  {columns.map((label) => (
                    <TableHead key={label} className={headerClass}>
                      {label}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.tickers.map((row) => (
                  <TableRow
                    key={row.ticker}
                    className="border-b-[var(--row-separator)] hover:bg-transparent"
                  >
                    <TableCell className="py-2 pr-1 pl-5 font-semibold text-[var(--color-gold)]">
                      {row.ticker}
                    </TableCell>
                    <TableCell className="cell-computed px-1 py-2">
                      {fmtUSD(row.shares_value)}
                    </TableCell>
                    <TableCell className="cell-computed px-1 py-2">
                      {fmtUSD(row.put_obligation)}
                    </TableCell>
                    <TableCell className="cell-computed px-1 py-2">
                      {fmtUSD(row.buying_power)}
                    </TableCell>
                    <TableCell className="cell-computed px-1 py-2">
                      {fmtUSD(row.exposure)}
                    </TableCell>
                    <TableCell className="cell-computed py-2 pr-5 pl-1">
                      {percent(row.share_of_total)}
                    </TableCell>
                  </TableRow>
                ))}
                {data.tickers.length === 0 && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={columns.length} className="cell-computed px-5 py-4">
                      No holdings or open trades yet.
                    </TableCell>
                  </TableRow>
                )}
                {data.tickers.length > 0 && (
                  <TableRow className="font-semibold hover:bg-transparent">
                    <TableCell className="py-2 pr-1 pl-5">Total</TableCell>
                    <TableCell />
                    <TableCell className="cell-computed px-1 py-2">
                      {fmtUSD(data.total_put_obligation)}
                    </TableCell>
                    <TableCell className="cell-computed px-1 py-2">
                      {fmtUSD(data.total_buying_power)}
                    </TableCell>
                    <TableCell className="cell-computed px-1 py-2">
                      {fmtUSD(data.total_exposure)}
                    </TableCell>
                    <TableCell />
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <span className="refresh-caption">
            Exposure is share value plus what open short puts would cost if assigned. Calls and long
            options count toward buying power only.
          </span>
          {data.unpriced_tickers.length > 0 && (
            <span className="refresh-caption">
              No share price for {data.unpriced_tickers.join(", ")}, so left out of total exposure.
            </span>
          )}
        </>
      )}
    </div>
  );
}
