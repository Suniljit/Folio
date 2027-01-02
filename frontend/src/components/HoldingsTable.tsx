import { AddHoldingButton } from "./AddHoldingButton";
import { HoldingRow } from "./HoldingRow";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "./ui/table";
import { UnpricedNote } from "./UnpricedNote";
import { fmtPct, fmtPLWhole, fmtUSDWhole, plClass } from "../format";
import { nyseOpen } from "../nyse";
import type { Holding, Totals } from "../types";

interface HoldingsTableProps {
  holdings: Holding[];
  totals: Totals;
  onEdit: (clientKey: string) => void;
  onAddOpen: () => void;
}

const columns = [
  "Holding",
  "Shares",
  "Avg price",
  "Price",
  "Today per share",
  "Today",
  "Value",
  "Share",
  "P/L",
  "P/L %",
  "",
];

const headerClass =
  "h-auto whitespace-normal px-2 py-3 text-right text-xs font-medium text-muted-foreground first:pl-4 first:text-left last:pr-4";

export function HoldingsTable({ holdings, totals, onEdit, onAddOpen }: HoldingsTableProps) {
  // Largest first; holdings without a price go last.
  const sorted = [...holdings].sort((a, b) => (b.market_value ?? -1) - (a.market_value ?? -1));
  const summary = [
    { label: "Market value", value: fmtUSDWhole(totals.market_value), tone: "" },
    {
      label: "Today",
      value: fmtPLWhole(totals.day_change),
      tone: plClass(totals.day_change),
      note: [
        totals.day_change_pct === null ? "" : fmtPct(totals.day_change_pct),
        totals.day_change !== null && totals.day_unknown_count > 0
          ? `${totals.day_unknown_count} left out`
          : "",
        nyseOpen(new Date()) ? "" : "last trading day",
      ]
        .filter(Boolean)
        .join(" · "),
    },
    { label: "Total cost", value: fmtUSDWhole(totals.total_cost), tone: "" },
    {
      label: "Unrealised P/L",
      value: fmtPLWhole(totals.unrealized_pl),
      tone: plClass(totals.unrealized_pl),
    },
  ];

  return (
    <>
      <dl className="summary-strip">
        {summary.map((item) => (
          <div key={item.label}>
            <dt>{item.label}</dt>
            <dd className={item.tone}>{item.value}</dd>
            {item.note && <dd className="refresh-caption">{item.note}</dd>}
          </div>
        ))}
      </dl>
      <UnpricedNote count={totals.unpriced_count} />
      <div className="holdings-panel">
        <Table>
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
            {sorted.map((h) => (
              <HoldingRow
                key={h.clientKey}
                holding={h}
                share={
                  h.market_value === null || !totals.market_value
                    ? null
                    : h.market_value / totals.market_value
                }
                onEdit={onEdit}
              />
            ))}
          </TableBody>
        </Table>
        <AddHoldingButton onOpen={onAddOpen} />
      </div>
    </>
  );
}
