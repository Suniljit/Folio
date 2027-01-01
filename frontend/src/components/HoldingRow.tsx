import { TableCell, TableRow } from "./ui/table";
import { Button } from "./ui/button";
import { fmtPct, fmtPL, fmtUSD, plClass } from "../format";
import type { Holding } from "../types";

interface HoldingRowProps {
  holding: Holding;
  /** This holding's part of the value of all priced holdings. */
  share: number | null;
  onEdit: (clientKey: string) => void;
}

const number = "px-2 py-2 text-right tabular-nums";

export function HoldingRow({ holding, share, onEdit }: HoldingRowProps) {
  return (
    <TableRow className="border-b-[var(--row-separator)] hover:bg-transparent">
      <TableCell className="max-w-[220px] truncate py-2 pr-2 pl-4" title={holding.company_name}>
        <span className="font-semibold text-[var(--color-brand)]">{holding.ticker}</span>{" "}
        <span className="refresh-caption">{holding.company_name}</span>
      </TableCell>
      <TableCell className={number}>{holding.shares_owned}</TableCell>
      <TableCell className={number}>{fmtUSD(holding.avg_price)}</TableCell>
      <TableCell className={number}>{fmtUSD(holding.fees)}</TableCell>
      <TableCell className={number}>{fmtUSD(holding.current_price)}</TableCell>
      <TableCell className={number}>{fmtUSD(holding.total_cost)}</TableCell>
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
        <Button type="button" variant="outline" size="xs" onClick={() => onEdit(holding.clientKey)}>
          Edit
        </Button>
      </TableCell>
    </TableRow>
  );
}
