import { useEffect, useState } from "react";
import { getExposure, getIndustries } from "../api";
import { fmtUSD } from "../format";
import type { ExposureResponse, IndustryExposure } from "../types";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

const REFRESH_INTERVAL_MS = 30_000;

const columns = ["Ticker", "Shares value", "Puts if assigned", "Exposure", "Share"];

const headerClass =
  "h-auto whitespace-normal px-1 py-3.5 text-xs font-medium text-muted-foreground first:pl-5 last:pr-5";

function percent(share: number | null): string {
  return share === null ? "n/a" : `${(share * 100).toFixed(1)}%`;
}

function IndustryTable({ industries }: { industries: IndustryExposure[] }) {
  return (
    <>
      <span className="dashboard-section-label">Exposure by industry</span>
      <div className="holdings-panel">
        <Table className="table-fixed">
          <TableHeader>
            <TableRow className="border-b-[var(--color-line-strong)] hover:bg-transparent">
              {["Industry", "Tickers", "Exposure", "Share"].map((label) => (
                <TableHead key={label} className={headerClass}>
                  {label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {industries.map((row) => (
              <TableRow
                key={row.industry}
                className="border-b-[var(--row-separator)] hover:bg-transparent"
              >
                <TableCell className="py-2 pr-1 pl-5 font-semibold whitespace-normal">
                  {row.industry || "No industry listed"}
                </TableCell>
                <TableCell className="px-1 py-2 whitespace-normal">
                  {row.tickers.join(", ")}
                </TableCell>
                <TableCell className="cell-computed px-1 py-2">{fmtUSD(row.exposure)}</TableCell>
                <TableCell className="cell-computed py-2 pr-5 pl-1">
                  {percent(row.share_of_total)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

export function ExposureSection() {
  const [data, setData] = useState<ExposureResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [industries, setIndustries] = useState<IndustryExposure[] | null>(null);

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
    // Company lookups can be slow, so the ticker table does not wait for them.
    const loadIndustries = () =>
      getIndustries().then(
        (response) => active && setIndustries(response.industries),
        // Keep what is already shown.
        () => {},
      );
    const refresh = () => {
      load();
      loadIndustries();
    };
    refresh();
    const interval = window.setInterval(refresh, REFRESH_INTERVAL_MS);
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
                <TableRow className="border-b-[var(--color-line-strong)] hover:bg-transparent">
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
                    <TableCell className="py-2 pr-1 pl-5 font-semibold">{row.ticker}</TableCell>
                    <TableCell className="cell-computed px-1 py-2">
                      {fmtUSD(row.shares_value)}
                    </TableCell>
                    <TableCell className="cell-computed px-1 py-2">
                      {fmtUSD(row.put_obligation)}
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
            options are not included.
          </span>
          {industries && industries.length > 0 && <IndustryTable industries={industries} />}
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
