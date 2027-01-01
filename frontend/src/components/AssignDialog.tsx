import { useState } from "react";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { fmtUSD } from "../format";
import { contractName } from "../trades";
import type { OptionTrade } from "../types";

interface AssignDialogProps {
  trade: OptionTrade;
  onClose: () => void;
  onSubmit: (fields: { share_sale_price: number | null; fees: number }) => Promise<void>;
}

export function AssignDialog({ trade, onClose, onSubmit }: AssignDialogProps) {
  const [price, setPrice] = useState("");
  const [fees, setFees] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const title = `Assigned ${contractName(trade)}`;

  const submit = async () => {
    if (!(Number(price) >= 0)) return setError("Share sale price cannot be negative.");
    if (!(Number(fees) >= 0)) return setError("Fees cannot be negative.");
    setSubmitting(true);
    await onSubmit({
      share_sale_price: price.trim() === "" ? null : Number(price),
      fees: Math.round((trade.fees + Number(fees)) * 100) / 100,
    });
  };

  const field = (id: string, label: string, value: string, set: (v: string) => void) => (
    <div className="modal-field">
      <label className="modal-field-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="modal-input"
        type="number"
        step="any"
        placeholder="0.00"
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        aria-label={title}
        onInteractOutside={(e) => e.preventDefault()}
        className="max-w-[420px] gap-[22px] rounded-[16px] border-[var(--color-line-strong)] bg-[var(--color-surface)] px-6 py-6"
      >
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">{title}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            if (!submitting) submit();
          }}
        >
          <div className="modal-fields">
            <p className="text-sm text-muted-foreground">
              {trade.contracts * 100} shares bought at {fmtUSD(trade.strike)}. Leave the price blank
              if you have not sold them yet.
            </p>
            <div className="modal-field-row">
              {field("assign-price", "Shares sold at (per share)", price, setPrice)}
              {field("assign-fees", "Share sale fees", fees, setFees)}
            </div>
            {error && (
              <div role="alert" className="modal-error">
                {error}
              </div>
            )}
          </div>
          <DialogFooter className="m-0 flex-row justify-end gap-[10px] rounded-none border-t-0 bg-transparent p-0">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="brand" disabled={submitting}>
              Mark assigned
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
