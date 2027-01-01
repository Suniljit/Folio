import { useState } from "react";
import { toast } from "sonner";
import { AddOptionTradeButton } from "./AddOptionTradeButton";
import { ImportDialog } from "./ImportDialog";
import { OPTION_COLUMN_COUNT, OptionTradeRow } from "./OptionTradeRow";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import type { OptionTrade } from "../types";

interface OptionTradesTableProps {
  optionTrades: OptionTrade[];
  ibkrConnected: boolean;
  onEdit: (clientKey: string) => void;
  onRoll: (clientKey: string) => void;
  onUndoRoll: (clientKey: string) => void;
  onAddOpen: () => void;
  onImported: () => void;
  view: TradesView;
  onViewChange: (view: TradesView) => void;
}

export type TradeFilter = "open" | "finished" | "all";

/** Lives in App so that switching tabs does not reset it. */
export interface TradesView {
  filter: TradeFilter;
  expanded: string[];
}

const filters: { id: TradeFilter; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "finished", label: "Closed" },
  { id: "all", label: "All" },
];

const columns = [
  "Position",
  "Origin",
  "DTE",
  "Qty",
  "Entry",
  "Now",
  "Extrinsic",
  "Total P/L",
  "Leg %",
  "",
];

const columnWidths = ["23%", "8%", "8%", "5%", "9%", "9%", "9%", "9%", "7%", "13%"];

const headerClass =
  "h-auto whitespace-normal px-1 py-3.5 text-[11px] tracking-[0.04em] uppercase text-muted-foreground first:pl-5 last:pr-5";

export function OptionTradesTable({
  optionTrades,
  ibkrConnected,
  onEdit,
  onRoll,
  onUndoRoll,
  onAddOpen,
  onImported,
  view,
  onViewChange,
}: OptionTradesTableProps) {
  const { filter, expanded } = view;
  const toggleExpanded = (clientKey: string) =>
    onViewChange({
      filter,
      expanded: expanded.includes(clientKey)
        ? expanded.filter((key) => key !== clientKey)
        : [...expanded, clientKey],
    });
  const [importing, setImporting] = useState(false);

  // Soonest expiry first; finished trades show the most recent first.
  const visible = optionTrades
    .filter((t) => filter === "all" || (t.status === "open") === (filter === "open"))
    .sort((a, b) => {
      const order = a.expiration_date.localeCompare(b.expiration_date);
      return filter === "finished" ? -order : order;
    });

  return (
    <>
      <div className="trade-filters">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`trade-filter ${f.id === filter ? "active" : ""}`}
            aria-pressed={f.id === filter}
            onClick={() => onViewChange({ filter: f.id, expanded })}
          >
            {f.label}
          </button>
        ))}
        <button type="button" className="trade-filter ml-auto" onClick={() => setImporting(true)}>
          Import from IBKR
        </button>
      </div>
      <div className="trades-panel">
        {!ibkrConnected && (
          <div className="mb-3 rounded-[10px] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] px-4 py-2 text-[13px] text-[oklch(0.7_0.14_60)]">
            IBKR not connected, so open trades have no price. Open TWS and make sure the API is
            enabled.
          </div>
        )}
        <Table className="table-fixed">
          <colgroup>
            {columnWidths.map((width, i) => (
              <col key={i} style={{ width }} />
            ))}
          </colgroup>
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
            {visible.map((t) => (
              <OptionTradeRow
                key={t.clientKey}
                trade={t}
                expanded={expanded.includes(t.clientKey)}
                onToggle={toggleExpanded}
                onEdit={onEdit}
                onRoll={onRoll}
                onUndoRoll={onUndoRoll}
              />
            ))}
            {visible.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={OPTION_COLUMN_COUNT} className="cell-computed px-5 py-4">
                  No trades here yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        <AddOptionTradeButton onOpen={onAddOpen} />
      </div>
      {importing && (
        <ImportDialog
          onClose={() => setImporting(false)}
          onImported={({ created, updated }) => {
            setImporting(false);
            toast(`${created} added, ${updated} updated`);
            onImported();
          }}
        />
      )}
    </>
  );
}
