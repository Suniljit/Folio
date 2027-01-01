import { useState } from "react";
import { ValidationError } from "../api";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { contractName, tradeFields } from "../trades";
import { localToday } from "../lib/utils";
import type { OptionTrade, OptionTradeFields } from "../types";

interface CloseTradeDialogProps {
  trade: OptionTrade;
  onClose: () => void;
  onSubmit: (fields: OptionTradeFields) => Promise<void>;
}

export function CloseTradeDialog({ trade, onClose, onSubmit }: CloseTradeDialogProps) {
  const [price, setPrice] = useState("");
  const [date, setDate] = useState(localToday);
  const [fees, setFees] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const title = `Close ${contractName(trade)}`;

  const submit = async () => {
    if (price.trim() === "" || !(Number(price) >= 0)) return setError("Enter the price per share.");
    if (!date) return setError("Enter the close date.");
    if (!(Number(fees) >= 0)) return setError("Fees cannot be negative.");
    setSubmitting(true);
    setError("");
    try {
      await onSubmit({
        ...tradeFields(trade),
        status: "closed",
        close_price: Number(price),
        close_date: date,
        fees: Math.round((trade.fees + Number(fees)) * 100) / 100,
      });
    } catch (err) {
      setError(
        err instanceof ValidationError
          ? Object.values(err.fieldErrors).join(" ")
          : "Something went wrong. Please try again.",
      );
      setSubmitting(false);
    }
  };

  const field = (id: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div className="modal-field">
      <label className="modal-field-label" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="modal-input" {...props} />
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
            {field(
              "close-price",
              `${trade.direction === "short" ? "Buyback" : "Sale"} price (per share)`,
              {
                type: "number",
                step: "any",
                placeholder: "0.00",
                autoFocus: true,
                value: price,
                onChange: (e) => setPrice(e.target.value),
              },
            )}
            <div className="modal-field-row">
              {field("close-date", "Close date", {
                type: "date",
                value: date,
                onChange: (e) => setDate(e.target.value),
              })}
              {field("close-fees", "Closing fees", {
                type: "number",
                step: "any",
                placeholder: "0.00",
                value: fees,
                onChange: (e) => setFees(e.target.value),
              })}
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
              Close position
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
