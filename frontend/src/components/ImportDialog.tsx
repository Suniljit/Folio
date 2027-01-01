import { useState } from "react";
import { previewIbkrImport, runIbkrImport, ValidationError } from "../api";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import type { ImportCandidate, ImportPreview, ImportResult } from "../types";

const ORIGINS = ["Sunil", "Adam", "Bang"];

function canImport(c: ImportCandidate): boolean {
  return c.action === "new" || c.action === "update";
}

function note(c: ImportCandidate): string {
  if (c.action === "imported") return "Already imported";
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

interface ImportDialogProps {
  onClose: () => void;
  onImported: (result: ImportResult) => void;
}

export function ImportDialog({ onClose, onImported }: ImportDialogProps) {
  const [startDate, setStartDate] = useState(`${new Date().getFullYear() - 1}-01-01`);
  const [origin, setOrigin] = useState(ORIGINS[0]);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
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

  const fetchTrades = () =>
    attempt(async () => {
      setPreview(null);
      const next = await previewIbkrImport(startDate);
      setPreview(next);
      // Anything that might double up is left for you to tick.
      setSelected(
        new Set(next.trades.filter((c) => canImport(c) && !c.possible_duplicate).map((c) => c.key)),
      );
    });

  const importSelected = () =>
    attempt(async () => onImported(await runIbkrImport([...selected], origin)));

  const toggle = (key: string) =>
    setSelected((keys) => {
      const next = new Set(keys);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        aria-label="Import from IBKR"
        // A stray click must not throw away what has been typed; Cancel, X and Esc still close.
        onInteractOutside={(e) => e.preventDefault()}
        className="max-w-[640px] gap-[18px] rounded-[24px] border-[var(--color-line-strong)] bg-[var(--color-surface)] px-8 pt-[30px] pb-7 sm:max-w-[640px]"
      >
        <DialogHeader>
          <DialogTitle className="text-[20px] font-[650] tracking-[-0.01em] text-[var(--color-heading)]">
            Import from IBKR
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
                onChange={(e) => setOrigin(e.target.value)}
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
                Trades up to {preview.end_date}. Buying power is set to strike x 100 x contracts, so
                check it after importing.
              </p>
              {preview.warnings.map((warning) => (
                <div key={warning} className="modal-error">
                  {warning}
                </div>
              ))}
              {preview.trades.length === 0 && <p className="refresh-caption">No option trades.</p>}
              {preview.trades.map((c) => (
                <label key={c.key} className="import-row">
                  <input
                    type="checkbox"
                    checked={selected.has(c.key)}
                    disabled={!canImport(c)}
                    onChange={() => toggle(c.key)}
                  />
                  <span>
                    {describe(c)}
                    <span className="refresh-caption block">{note(c)}</span>
                  </span>
                </label>
              ))}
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
              disabled={busy || selected.size === 0}
              onClick={importSelected}
            >
              Import {selected.size}
            </Button>
          ) : (
            <Button type="button" variant="brand" disabled={busy} onClick={fetchTrades}>
              Fetch trades
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
