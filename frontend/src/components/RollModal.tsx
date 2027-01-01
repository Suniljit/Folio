import { useEffect, useState } from "react";
import { ValidationError } from "../api";
import { fmtPL, fmtUSD, plClass } from "../format";
import { localToday } from "../lib/utils";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import type { OptionRollFields, OptionTrade } from "../types";

const emptyForm = {
  roll_date: "",
  buyback_price: "",
  share_sale_price: "",
  new_strike: "",
  new_expiration: "",
  new_premium: "",
  fees: "",
  buying_power: "",
};

type Field = keyof typeof emptyForm;

function validate(form: typeof emptyForm, assigned: boolean): Record<string, string> {
  const errors: Record<string, string> = {};
  const isPrice = (raw: string) => raw.trim() !== "" && Number(raw) >= 0;

  if (!form.roll_date) errors.roll_date = "Roll date is required.";
  if (assigned && !isPrice(form.share_sale_price))
    errors.share_sale_price = "Stock sell price is required.";
  if (!assigned && !isPrice(form.buyback_price))
    errors.buyback_price = "Buyback price is required.";
  if (!(Number(form.new_premium) > 0)) errors.new_premium = "Sell price must be greater than 0.";
  if (!(Number(form.new_strike) > 0)) errors.new_strike = "Strike must be greater than 0.";
  if (!form.new_expiration) errors.new_expiration = "Expiration is required.";
  else if (form.new_expiration < form.roll_date)
    errors.new_expiration = "Expiration must not be before the roll date.";
  if (form.fees.trim() !== "" && !(Number(form.fees) >= 0))
    errors.fees = "Fees cannot be negative.";
  if (form.buying_power.trim() !== "" && !(Number(form.buying_power) > 0))
    errors.buying_power = "Buying power must be greater than 0.";

  return errors;
}

// A sold put ties up cash in proportion to its strike. Anything else is left as it is.
function suggestedBuyingPower(trade: OptionTrade, newStrike: string): string {
  const scales = trade.option_type === "put" && trade.strike > 0 && Number(newStrike) > 0;
  const amount = scales
    ? (trade.buying_power * Number(newStrike)) / trade.strike
    : trade.buying_power;
  return String(Math.round(amount * 100) / 100);
}

interface RollModalProps {
  trade: OptionTrade | undefined;
  onClose: () => void;
  onSubmit: (roll: OptionRollFields) => Promise<void>;
}

export function RollModal({ trade, onClose, onSubmit }: RollModalProps) {
  const [form, setForm] = useState(emptyForm);
  const [assigned, setAssigned] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  // Until typed over, buying power follows the new strike.
  const [typedBuyingPower, setTypedBuyingPower] = useState(false);
  const open = trade !== undefined;

  useEffect(() => {
    if (!trade) return;
    setForm({ ...emptyForm, roll_date: localToday(), new_strike: String(trade.strike) });
    setTypedBuyingPower(false);
    setAssigned(false);
    setFieldErrors({});
    setSubmitting(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!trade) return null;

  const buyingPower = typedBuyingPower
    ? form.buying_power
    : suggestedBuyingPower(trade, form.new_strike);

  const handleSubmit = async () => {
    const errors = validate({ ...form, buying_power: buyingPower }, assigned);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        roll_date: form.roll_date,
        assigned,
        buyback_price: assigned ? null : Number(form.buyback_price),
        share_sale_price: assigned ? Number(form.share_sale_price) : null,
        new_strike: Number(form.new_strike),
        new_expiration: form.new_expiration,
        new_premium: Number(form.new_premium),
        fees: form.fees.trim() === "" ? 0 : Number(form.fees),
        buying_power: buyingPower.trim() === "" ? null : Number(buyingPower),
      });
    } catch (err) {
      setFieldErrors(
        err instanceof ValidationError
          ? err.fieldErrors
          : { _global: "Something went wrong. Please try again." },
      );
    } finally {
      setSubmitting(false);
    }
  };

  const field = (name: Field, label: string, type = "number") => (
    <div className="modal-field">
      <label className="modal-field-label" htmlFor={`roll-${name}`}>
        {label}
      </label>
      <input
        id={`roll-${name}`}
        type={type}
        placeholder={type === "number" ? "0.00" : undefined}
        className={fieldErrors[name] ? "modal-input modal-input-invalid" : "modal-input"}
        value={name === "buying_power" ? buyingPower : form[name]}
        onChange={(e) => {
          const { value } = e.target;
          if (name === "buying_power") setTypedBuyingPower(true);
          setForm((f) => ({ ...f, [name]: value }));
          setFieldErrors((errs) => ({ ...errs, [name]: "" }));
        }}
      />
      {fieldErrors[name] && <div className="modal-field-error">{fieldErrors[name]}</div>}
    </div>
  );

  const title = `Roll ${trade.ticker} ${trade.strike} ${trade.option_type === "call" ? "C" : "P"}`;
  const shares = trade.contracts * 100;

  // The cash this roll brings in, or costs, once both legs and fees are counted.
  const old = assigned ? form.share_sale_price : form.buyback_price;
  const net =
    old.trim() !== "" && Number(form.new_premium) > 0
      ? (Number(form.new_premium) + (assigned ? Number(old) - trade.strike : -Number(old))) *
          shares -
        Number(form.fees)
      : null;

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        aria-label={title}
        // A stray click must not throw away what has been typed; Cancel, X and Esc still close.
        onInteractOutside={(e) => e.preventDefault()}
        className="max-w-[520px] gap-[22px] rounded-[24px] border-[var(--color-line-strong)] bg-[var(--color-surface)] px-8 pt-[30px] pb-7"
      >
        <form
          noValidate
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            if (!submitting) handleSubmit();
          }}
        >
          <DialogHeader>
            <DialogTitle className="text-[20px] font-[650] tracking-[-0.01em] text-[var(--color-heading)]">
              {title}
            </DialogTitle>
          </DialogHeader>

          <div className="modal-fields max-h-[65vh] overflow-y-auto pr-1">
            {/* Only a put leaves you buying shares. */}
            {trade.option_type === "put" && (
              <div className="flex gap-1.5" role="group" aria-label="Assignment">
                {[false, true].map((value) => (
                  <button
                    key={String(value)}
                    type="button"
                    className={`trade-filter ${assigned === value ? "active" : ""}`}
                    aria-pressed={assigned === value}
                    onClick={() => {
                      setAssigned(value);
                      setFieldErrors({});
                    }}
                  >
                    {value ? "Assigned" : "Not assigned"}
                  </button>
                ))}
              </div>
            )}

            <fieldset className="modal-group">
              <legend>{assigned ? "Shares" : "Old option"}</legend>
              {assigned && (
                <p className="text-sm text-muted-foreground">
                  {shares} shares bought at {fmtUSD(trade.strike)}.
                </p>
              )}
              <div className="modal-field-row">
                {assigned
                  ? field("share_sale_price", "Stock Sell Price (per share)")
                  : field("buyback_price", "Option Buyback Price (per share)")}
                {field("roll_date", "Roll Date", "date")}
              </div>
            </fieldset>

            <fieldset className="modal-group">
              <legend>New option</legend>
              <div className="modal-field-row">
                {field("new_premium", "Option Sell Price (per share)")}
                {field("new_strike", "New Strike")}
              </div>
              <div className="modal-field-row">
                {field("new_expiration", "New Expiration", "date")}
                {field("fees", "Fees for this roll")}
              </div>
              <div className="modal-field-row">{field("buying_power", "Buying Power")}</div>
            </fieldset>

            {net !== null && (
              <p className="form-preview">
                Net credit <b className={plClass(net)}>{fmtPL(net)}</b>
              </p>
            )}

            {(fieldErrors._global || fieldErrors.assigned) && (
              <div className="modal-error">{fieldErrors._global || fieldErrors.assigned}</div>
            )}
          </div>

          <DialogFooter className="m-0 flex-row justify-end gap-[10px] rounded-none border-t-0 bg-transparent p-0">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="brand" disabled={submitting}>
              Record Roll
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
