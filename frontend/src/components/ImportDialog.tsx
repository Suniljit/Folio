import { useEffect, useRef, useState } from "react";
import { previewIbkrImport, runIbkrImport, ValidationError } from "../api";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { fmtUSD } from "../format";
import type { HoldingCandidate, ImportCandidate, ImportPreview, ImportResult } from "../types";

const ORIGINS = ["Sunil", "Adam", "Bang"];

function canImport(c: ImportCandidate): boolean {
  return c.action === "new" || c.action === "update";
}

function note(c: ImportCandidate): string {
  if (c.action === "review") return "Differs from an earlier import, so edit it by hand";
  if (c.action === "update") return "Updates the imported trade, replacing its amounts";
  return c.possible_duplicate ? "May already be in Folio" : "New";
}

function describe(c: ImportCandidate): string {
  const side = c.direction === "short" ? "Sold" : "Bought";
  const rolls = c.roll_count ? `, rolled ${c.roll_count}x` : "";
  return (
    `${side} ${c.contracts} ${c.ticker} ${c.strike} ${c.option_type} ` +
    `exp ${c.expiration_date} (opened ${c.open_date}, ${c.status}${rolls})`
  );
}

function describeHolding(h: HoldingCandidate): string {
  const held = `${h.shares} at ${fmtUSD(h.avg_price)}`;
  const mine = `${h.current_shares} at ${fmtUSD(h.current_avg_price)}`;
  if (h.action === "new") return `${h.ticker}: ${held}`;
  if (h.action === "update") return `${h.ticker}: ${mine} becomes ${held}`;
  if (h.action === "remove") return `${h.ticker}: ${mine}`;
  return `${h.ticker}: IBKR has ${h.shares === null ? "none" : held}`;
}

const HOLDING_NOTES: Record<string, string> = {
  new: "New",
  update: "Replaces shares and average price. IBKR's average includes fees.",
  remove: "Not held at IBKR. Tick to remove it from Folio.",
  review: "Folio has more than one row for this ticker, so edit it by hand",
};

function toggled(keys: Set<string>, key: string): Set<string> {
  const next = new Set(keys);
  if (!next.delete(key)) next.add(key);
  return next;
}

interface ImportDialogProps {
  onClose: () => void;
  onImported: (result: ImportResult) => void;
}

export function ImportDialog({ onClose, onImported }: ImportDialogProps) {
  // Empty until IBKR answers: the server knows where the last import read from.
  const [startDate, setStartDate] = useState("");
  const [origin, setOrigin] = useState(ORIGINS[0]);
  const [origins, setOrigins] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [trades, setTrades] = useState<Set<string>>(new Set());
  const [holdings, setHoldings] = useState<Set<string>>(new Set());
  const [history, setHistory] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const attempt = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      if (err instanceof ValidationError) setError(Object.values(err.fieldErrors).join(" "));
      else setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const fetchTrades = (from?: string) =>
    attempt(async () => {
      setPreview(null);
      const next = await previewIbkrImport(from);
      setPreview(next);
      setStartDate(next.start_date);
      // Anything that might double up or remove something is left for you to tick.
      setTrades(
        new Set(next.trades.filter((c) => canImport(c) && !c.possible_duplicate).map((c) => c.key)),
      );
      setHoldings(
        new Set(
          next.holdings
            .filter((h) => h.action === "new" || h.action === "update")
            .map((h) => h.ticker),
        ),
      );
    });

  // One click: opening the dialog asks IBKR. Only once, as IBKR limits requests.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    fetchTrades();
  });

  const shownTrades = preview?.trades.filter((c) => c.action !== "imported") ?? [];
  const shownHoldings = preview?.holdings.filter((h) => h.action !== "unchanged") ?? [];
  const transactions = preview?.stock_transactions.filter((t) => !t.possible_duplicate) ?? [];
  const typed = (preview?.stock_transactions.length ?? 0) - transactions.length;
  const imported = (preview?.trades.length ?? 0) - shownTrades.length;
  const count = trades.size + holdings.size + (history ? transactions.length : 0);

  const importSelected = () =>
    attempt(async () =>
      onImported(
        await runIbkrImport({
          keys: [...trades],
          origin,
          origins,
          holdings: [...holdings],
          history: history && transactions.length > 0,
        }),
      ),
    );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        aria-label="Sync with IBKR"
        // A stray click must not throw away what has been typed; Cancel, X and Esc still close.
        onInteractOutside={(e) => e.preventDefault()}
        className="max-w-[640px] gap-[18px] rounded-[24px] border-[var(--color-line-strong)] bg-[var(--color-surface)] px-8 pt-[30px] pb-7 sm:max-w-[640px]"
      >
        <DialogHeader>
          <DialogTitle className="text-[20px] font-[650] tracking-[-0.01em] text-[var(--color-heading)]">
            Sync with IBKR
          </DialogTitle>
        </DialogHeader>

        <div className="modal-fields max-h-[65vh] overflow-y-auto pr-1">
          <div className="modal-field-row">
            <div className="modal-field">
              <label className="modal-field-label" htmlFor="import-start">
                Trades from
              </label>
              <input
                id="import-start"
                type="date"
                className="modal-input"
                value={startDate}
                disabled={busy}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPreview(null);
                }}
              />
            </div>
            <div className="modal-field">
              <label className="modal-field-label" htmlFor="import-origin">
                Origin for new trades
              </label>
              <select
                id="import-origin"
                className="modal-input"
                value={origin}
                onChange={(e) => {
                  setOrigin(e.target.value);
                  setOrigins({});
                }}
              >
                {ORIGINS.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </div>
          </div>

          {busy && !preview && (
            <p className="refresh-caption">Asking IBKR. This can take a minute or more.</p>
          )}

          {preview && (
            <>
              <p className="refresh-caption">
                Up to {preview.end_date}. Nothing is saved until you click Import.
                {imported > 0 && ` ${imported} trades are already in Folio.`}
              </p>
              {preview.warnings.map((warning) => (
                <div key={warning} className="modal-error">
                  {warning}
                </div>
              ))}
              {shownTrades.length === 0 &&
                shownHoldings.length === 0 &&
                preview.stock_transactions.length === 0 && (
                  <p className="refresh-caption">Nothing new.</p>
                )}

              {shownTrades.length > 0 && (
                <>
                  <h3 className="modal-field-label">Option trades</h3>
                  <p className="refresh-caption">
                    Buying power is set to strike x 100 x contracts, so check it after importing.
                  </p>
                </>
              )}
              {shownTrades.map((c) => (
                <div key={c.key} className="flex items-start justify-between gap-3">
                  <label className="import-row">
                    <input
                      type="checkbox"
                      checked={trades.has(c.key)}
                      disabled={!canImport(c)}
                      onChange={() => setTrades((keys) => toggled(keys, c.key))}
                    />
                    <span>
                      {describe(c)}
                      <span className="refresh-caption block">{note(c)}</span>
                    </span>
                  </label>
                  {c.action === "new" && (
                    <select
                      aria-label={`Origin of ${describe(c)}`}
                      style={{ width: "auto", flexShrink: 0 }}
                      className="modal-input"
                      value={origins[c.key] ?? origin}
                      onChange={(e) => setOrigins({ ...origins, [c.key]: e.target.value })}
                    >
                      {ORIGINS.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  )}
                </div>
              ))}

              {shownHoldings.length > 0 && <h3 className="modal-field-label">Shares you hold</h3>}
              {shownHoldings.map((h) => (
                <label key={h.ticker} className="import-row">
                  <input
                    type="checkbox"
                    checked={holdings.has(h.ticker)}
                    disabled={h.action === "review"}
                    onChange={() => setHoldings((keys) => toggled(keys, h.ticker))}
                  />
                  <span>
                    {describeHolding(h)}
                    <span className="refresh-caption block">{HOLDING_NOTES[h.action]}</span>
                  </span>
                </label>
              ))}

              {preview.stock_transactions.length > 0 && (
                <>
                  <h3 className="modal-field-label">Share buys and sales</h3>
                  {transactions.length > 0 && (
                    <label className="import-row">
                      <input
                        type="checkbox"
                        checked={history}
                        onChange={() => setHistory((on) => !on)}
                      />
                      <span>
                        Add {transactions.length} to your history
                        {transactions.map((t, i) => (
                          <span key={i} className="refresh-caption block">
                            {t.date} {t.side === "buy" ? "Bought" : "Sold"} {t.shares} {t.ticker} at{" "}
                            {fmtUSD(t.price)}
                          </span>
                        ))}
                      </span>
                    </label>
                  )}
                  {typed > 0 && (
                    <p className="refresh-caption">
                      {typed} left out, as you typed an entry for that ticker and day.
                    </p>
                  )}
                </>
              )}
            </>
          )}

          {error && <div className="modal-error">{error}</div>}
        </div>

        <DialogFooter className="m-0 flex-row justify-end gap-[10px] rounded-none border-t-0 bg-transparent p-0">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {preview ? (
            <Button
              type="button"
              variant="brand"
              disabled={busy || count === 0}
              onClick={importSelected}
            >
              Import {count}
            </Button>
          ) : (
            <Button
              type="button"
              variant="brand"
              disabled={busy}
              onClick={() => fetchTrades(startDate || undefined)}
            >
              Fetch trades
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
