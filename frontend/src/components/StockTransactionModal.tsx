import { useState } from "react";
import { deleteStockTransaction, saveStockTransaction, ValidationError } from "../api";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { localToday } from "../lib/utils";
import type { StockTransaction } from "../types";

interface StockTransactionModalProps {
  /** The entry being edited; none when adding one. */
  entry?: StockTransaction;
  onClose: () => void;
  onSaved: () => void;
}

const FIELDS = [
  { name: "date", label: "Date", type: "date" },
  { name: "ticker", label: "Ticker", type: "text" },
  { name: "shares", label: "Shares", type: "number" },
  { name: "price", label: "Price per share", type: "number" },
  { name: "fees", label: "Fees", type: "number" },
] as const;

export function StockTransactionModal({ entry, onClose, onSaved }: StockTransactionModalProps) {
  const [form, setForm] = useState({
    date: entry?.date ?? localToday(),
    ticker: entry?.ticker ?? "",
    shares: entry ? String(entry.shares) : "",
    price: entry ? String(entry.price) : "",
    fees: entry ? String(entry.fees) : "",
  });
  const [side, setSide] = useState(entry?.side ?? "buy");
  const [busy, setBusy] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState("");

  const attempt = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await action();
      onSaved();
    } catch (err) {
      if (err instanceof ValidationError) setError(Object.values(err.fieldErrors).join(" "));
      else setError("Could not save. Try again.");
      setBusy(false);
    }
  };

  const save = () =>
    attempt(() =>
      saveStockTransaction(
        {
          date: form.date,
          ticker: form.ticker,
          side,
          shares: Number(form.shares),
          price: Number(form.price),
          fees: Number(form.fees),
        },
        entry?.id,
      ),
    );

  const title = entry ? "Edit buy or sale" : "Add a buy or sale";

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        aria-label={title}
        onInteractOutside={(e) => e.preventDefault()}
        className="max-w-[480px] gap-[18px] rounded-[24px] border-[var(--color-line-strong)] bg-[var(--color-surface)] px-8 pt-[30px] pb-7 sm:max-w-[480px]"
      >
        <DialogHeader>
          <DialogTitle className="text-[20px] font-[650] tracking-[-0.01em] text-[var(--color-heading)]">
            {title}
          </DialogTitle>
        </DialogHeader>
        <form
          className="modal-fields"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="modal-field">
            <label className="modal-field-label" htmlFor="entry-side">
              Bought or sold
            </label>
            <select
              id="entry-side"
              className="modal-input"
              value={side}
              onChange={(e) => setSide(e.target.value as "buy" | "sell")}
            >
              <option value="buy">Bought</option>
              <option value="sell">Sold</option>
            </select>
          </div>
          {FIELDS.map((field) => (
            <div key={field.name} className="modal-field">
              <label className="modal-field-label" htmlFor={`entry-${field.name}`}>
                {field.label}
              </label>
              <input
                id={`entry-${field.name}`}
                type={field.type}
                step="any"
                className="modal-input"
                value={form[field.name]}
                onChange={(e) => setForm({ ...form, [field.name]: e.target.value })}
              />
            </div>
          ))}
          <p className="refresh-caption">A record only. It does not change your holdings.</p>
          {error && <div className="modal-error">{error}</div>}
          <DialogFooter className="m-0 flex-row justify-end gap-[10px] rounded-none border-t-0 bg-transparent p-0">
            {entry && (
              <Button
                type="button"
                variant="outline"
                className="mr-auto"
                disabled={busy}
                onClick={() =>
                  confirmingDelete
                    ? attempt(() => deleteStockTransaction(entry.id))
                    : setConfirmingDelete(true)
                }
              >
                {confirmingDelete ? "Confirm delete" : "Delete"}
              </Button>
            )}
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="brand" disabled={busy}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
