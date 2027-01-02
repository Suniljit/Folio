import { useState } from "react";
import { toast } from "sonner";
import { IbkrWarning } from "./IbkrWarning";
import { ImportDialog } from "./ImportDialog";
import { importSummary } from "../format";
import { OptionsSummary } from "./OptionsSummary";
import { OptionTradeRow } from "./OptionTradeRow";
import { TradePanel, type TradeActions } from "./TradePanel";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import type { OptionTrade } from "../types";

export type TradeFilter = "open" | "finished" | "all";

/** Lives in App so that switching tabs does not reset it. */
export interface TradesView {
  filter: TradeFilter;
  selected: string | null;
}

interface OptionTradesTableProps extends TradeActions {
  optionTrades: OptionTrade[];
  ibkrConnected: boolean;
  onImported: () => void;
  view: TradesView;
  onViewChange: (view: TradesView) => void;
}

const filters: { id: TradeFilter; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "finished", label: "Closed" },
  { id: "all", label: "All" },
];

const openColumns = [
  "Position",
  "Days",
  "Stock vs strike",
  "Now",
  "Time value",
  "Delta",
  "P/L",
  "Of premium",
];

const finishedColumns = [
  "Position",
  "Result",
  "Closed",
  "Sold at",
  "Closed at",
  "P/L",
  "Of premium",
];

const headerClass =
  "h-auto whitespace-normal px-2 py-3 text-right text-xs font-medium text-muted-foreground first:pl-4 first:text-left last:pr-4";

// Open trades soonest expiry first; finished ones most recent first.
function groups(trades: OptionTrade[], filter: TradeFilter) {
  const visible = trades
    .filter((t) => filter === "all" || (t.status === "open") === (filter === "open"))
    .sort((a, b) => {
      const order = a.expiration_date.localeCompare(b.expiration_date);
      return filter === "finished" ? -order : order;
    });
  if (filter !== "open") return [{ label: "", trades: visible }];
  return [
    { label: "This week", trades: visible.filter((t) => t.remaining_dte <= 7) },
    { label: "Later", trades: visible.filter((t) => t.remaining_dte > 7) },
  ].filter((group) => group.trades.length > 0);
}

export function OptionTradesTable({
  optionTrades,
  ibkrConnected,
  onImported,
  view,
  onViewChange,
  ...actions
}: OptionTradesTableProps) {
  const { filter, selected } = view;
  const [importing, setImporting] = useState(false);
  const columns = filter === "finished" ? finishedColumns : openColumns;
  const shown = groups(optionTrades, filter);
  const selectedTrade = optionTrades.find((t) => t.clientKey === selected);
  const openCount = optionTrades.filter((t) => t.status === "open").length;
  const counts = {
    open: openCount,
    finished: optionTrades.length - openCount,
    all: optionTrades.length,
  };
  const close = () => onViewChange({ filter, selected: null });

  return (
    <div
      className="options-layout"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !importing) close();
      }}
    >
      <div className="dashboard-body min-w-0 flex-1">
        <OptionsSummary optionTrades={optionTrades} />
        <div className="trade-filters">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`trade-filter ${f.id === filter ? "active" : ""}`}
              aria-label={f.label}
              aria-pressed={f.id === filter}
              onClick={() => onViewChange({ filter: f.id, selected })}
            >
              {f.label} {counts[f.id]}
            </button>
          ))}
          <button type="button" className="trade-filter ml-auto" onClick={() => setImporting(true)}>
            Sync with IBKR
          </button>
        </div>
        <div className="trades-panel">
          {!ibkrConnected && (
            <IbkrWarning className="m-3">
              IBKR not connected, so open trades have no price. Open TWS and make sure the API is
              enabled.
            </IbkrWarning>
          )}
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
            {shown.map((group) => (
              <TableBody key={group.label}>
                {group.label && (
                  <TableRow className="border-0 hover:bg-transparent">
                    <TableCell colSpan={columns.length} className="refresh-caption pt-3 pb-1 pl-4">
                      {group.label}
                    </TableCell>
                  </TableRow>
                )}
                {group.trades.map((t) => (
                  <OptionTradeRow
                    key={t.clientKey}
                    trade={t}
                    finished={filter === "finished"}
                    selected={t.clientKey === selected}
                    onSelect={(clientKey) =>
                      onViewChange({ filter, selected: clientKey === selected ? null : clientKey })
                    }
                  />
                ))}
              </TableBody>
            ))}
          </Table>
          {shown.every((group) => group.trades.length === 0) && (
            <p className="refresh-caption px-4 py-4">No trades here yet.</p>
          )}
        </div>
      </div>
      {selectedTrade && (
        <TradePanel
          key={selectedTrade.clientKey}
          trade={selectedTrade}
          onDismiss={close}
          {...actions}
        />
      )}
      {importing && (
        <ImportDialog
          onClose={() => setImporting(false)}
          onImported={(result) => {
            setImporting(false);
            toast(importSummary(result));
            onImported();
          }}
        />
      )}
    </div>
  );
}
