import { useEffect, useState } from "react";
import { getCompany } from "../api";
import { TickerDates } from "./TickerDates";
import { TableCell, TableRow } from "./ui/table";
import { Button } from "./ui/button";
import { fmtPct, fmtPL, fmtUSD, plClass } from "../format";
import type { Company, Holding } from "../types";

interface HoldingRowProps {
  holding: Holding;
  /** This holding's part of the value of all priced holdings. */
  share: number | null;
  onEdit: (clientKey: string) => void;
}

const number = "px-2 py-2 text-right tabular-nums";

function useCompany(ticker: string): Company | undefined {
  const [found, setFound] = useState<{ ticker: string; company: Company }>();
  useEffect(() => {
    let current = true;
    // A description is extra: if it can't be fetched, the row simply goes without.
    getCompany(ticker).then(
      (company) => current && setFound({ ticker, company }),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [ticker]);
  return found?.ticker === ticker ? found.company : undefined;
}

export function HoldingRow({ holding, share, onEdit }: HoldingRowProps) {
  const company = useCompany(holding.ticker);
  const [expanded, setExpanded] = useState(false);
  const about = [company?.industry, company?.description].filter(Boolean).join(" · ");
  // The description stays behind a click; ETFs often have no industry to show.
  const brief = company?.industry || "About";
  return (
    <>
      <TableRow
        className={`hover:bg-transparent ${about ? "border-b-0" : "border-b-[var(--row-separator)]"}`}
      >
        <TableCell className="max-w-[220px] truncate py-2 pr-2 pl-4" title={holding.company_name}>
          <span className="font-semibold">{holding.ticker}</span>{" "}
          <span className="refresh-caption">{holding.company_name}</span>
          <TickerDates ticker={holding.ticker} />
        </TableCell>
        <TableCell className={number}>{holding.shares_owned}</TableCell>
        <TableCell className={number}>{fmtUSD(holding.avg_price)}</TableCell>
        <TableCell className={number}>{fmtUSD(holding.current_price)}</TableCell>
        <TableCell className={`${number} ${plClass(holding.day_change)}`}>
          {fmtPL(holding.day_change)}
          {holding.day_change_pct !== null && (
            <span className="block text-xs">{fmtPct(holding.day_change_pct)}</span>
          )}
        </TableCell>
        <TableCell className={`${number} ${plClass(holding.day_value_change)}`}>
          {fmtPL(holding.day_value_change)}
        </TableCell>
        <TableCell className={number}>{fmtUSD(holding.market_value)}</TableCell>
        <TableCell className={number}>
          {share === null ? "n/a" : `${Math.round(share * 100)}%`}
        </TableCell>
        <TableCell className={`${number} ${plClass(holding.unrealized_pl)}`}>
          {fmtPL(holding.unrealized_pl)}
        </TableCell>
        <TableCell className={`${number} ${plClass(holding.unrealized_pct)}`}>
          {fmtPct(holding.unrealized_pct)}
        </TableCell>
        <TableCell className="py-2 pr-4 pl-2 text-right">
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => onEdit(holding.clientKey)}
          >
            Edit
          </Button>
        </TableCell>
      </TableRow>
      {about && (
        <TableRow className="border-b-[var(--row-separator)] hover:bg-transparent">
          {/* max-w-0 stops a long description from widening the table. */}
          <TableCell colSpan={11} className="max-w-0 px-4 pt-0 pb-2 whitespace-normal">
            <button
              type="button"
              className="company-about"
              aria-expanded={expanded}
              aria-label={`About ${holding.ticker}: ${expanded ? about : brief}`}
              onClick={() => setExpanded((open) => !open)}
            >
              {expanded ? about : brief}
            </button>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
