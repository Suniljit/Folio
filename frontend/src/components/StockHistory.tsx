import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { getStockTransactions } from "../api";
import { ImportDialog } from "./ImportDialog";
import { StockTransactionModal } from "./StockTransactionModal";
import { Button } from "./ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import { fmtUSD, importSummary } from "../format";
import type { StockTransaction } from "../types";

const columns = ["Date", "Ticker", "Bought or sold", "Shares", "Price", "Fees", "Amount", ""];

const headerClass =
  "h-auto whitespace-normal px-2 py-3 text-right text-xs font-medium text-muted-foreground first:pl-4 first:text-left last:pr-4";
const number = "px-2 py-2 text-right tabular-nums";

/** Every share purchase and sale, and the way to bring them in from IBKR. */
export function StockHistory({ onImported }: { onImported: () => void }) {
  const [entries, setEntries] = useState<StockTransaction[]>([]);
  const [failed, setFailed] = useState(false);
  const [ticker, setTicker] = useState("");
  // null is closed; "new" adds one.
  const [editing, setEditing] = useState<StockTransaction | "new" | null>(null);
  const [importing, setImporting] = useState(false);

  const load = useCallback(() => {
    getStockTransactions().then(
      (next) => {
        setEntries(next);
        setFailed(false);
      },
      () => setFailed(true),
    );
  }, []);

  useEffect(load, [load]);

  const tickers = [...new Set(entries.map((e) => e.ticker))].sort();
  // A filter for a ticker that has since gone shows everything.
  const filter = tickers.includes(ticker) ? ticker : "";
  const shown = filter ? entries.filter((e) => e.ticker === filter) : entries;

  return (
    <section aria-label="Purchase history" className="mt-6">
      <div className="trade-filters items-center" style={{ marginBottom: 10 }}>
        <h2 className="text-sm font-semibold whitespace-nowrap">Purchase history</h2>
        {tickers.length > 1 && (
          <select
            aria-label="Ticker"
            style={{ width: "auto", padding: "5px 10px" }}
            className="modal-input"
            value={filter}
            onChange={(e) => setTicker(e.target.value)}
          >
            <option value="">All tickers</option>
            {tickers.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        )}
        <button type="button" className="trade-filter ml-auto" onClick={() => setImporting(true)}>
          Sync with IBKR
        </button>
      </div>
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
            {shown.map((e) => (
              <TableRow key={e.id} className="border-b-[var(--row-separator)] hover:bg-transparent">
                <TableCell className="py-2 pr-2 pl-4 tabular-nums">{e.date}</TableCell>
                <TableCell className={`${number} font-semibold`}>{e.ticker}</TableCell>
                <TableCell className={number}>
                  {e.side === "buy" ? "Bought" : "Sold"}
                  {e.note && <span className="refresh-caption block">{e.note}</span>}
                </TableCell>
                <TableCell className={number}>{e.shares}</TableCell>
                <TableCell className={number}>{fmtUSD(e.price)}</TableCell>
                <TableCell className={number}>{fmtUSD(e.fees)}</TableCell>
                <TableCell className={number}>{fmtUSD(e.amount)}</TableCell>
                <TableCell className="py-2 pr-4 pl-2 text-right">
                  <Button type="button" variant="outline" size="xs" onClick={() => setEditing(e)}>
                    Edit
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {failed && <p className="modal-error m-3">Could not load your purchase history.</p>}
        {!failed && entries.length === 0 && (
          <p className="refresh-caption px-4 py-4">Nothing recorded yet.</p>
        )}
        <div className="add-holding-row">
          <Button type="button" variant="brandOutline" size="sm" onClick={() => setEditing("new")}>
            + Add a buy or sale
          </Button>
        </div>
      </div>
      {editing && (
        <StockTransactionModal
          entry={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
      {importing && (
        <ImportDialog
          onClose={() => setImporting(false)}
          onImported={(result) => {
            setImporting(false);
            toast(importSummary(result));
            load();
            onImported();
          }}
        />
      )}
    </section>
  );
}
