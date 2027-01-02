import { useEffect, useState } from "react";
import { ValidationError } from "../api";
import { NewTradeContext } from "./NewTradeContext";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { fmtUSD } from "../format";
import { localToday } from "../lib/utils";
import type { OptionTradeFields, TradeStatus } from "../types";

const emptyForm = {
  origin: "",
  open_date: "",
  ticker: "",
  strategy: "",
  option_type: "",
  direction: "",
  expiration_date: "",
  buying_power: "",
  buy_price: "",
  fees: "",
  rolls_credit: "",
  last_trade_date: "",
  strike: "",
  entry_price: "",
  contracts: "",
  status: "open",
  close_date: "",
  close_price: "",
  share_sale_price: "",
  notes: "",
  entry_delta: "",
};

const ORIGINS = ["Sunil", "Adam", "Bang"];
const STRATEGIES = ["CSP", "Covered Call", "Long Put", "Long Call"];
const OTHER = "__other__";

const TYPES = [
  { label: "Sell put", direction: "short", option_type: "put", strategy: "CSP" },
  { label: "Sell call", direction: "short", option_type: "call", strategy: "Covered Call" },
  { label: "Buy put", direction: "long", option_type: "put", strategy: "Long Put" },
  { label: "Buy call", direction: "long", option_type: "call", strategy: "Long Call" },
];

// Fields under "More details"; an error in one of them opens that section.
const MORE_FIELDS = [
  "open_date",
  "origin",
  "strategy",
  "buying_power",
  "buy_price",
  "status",
  "close_date",
  "close_price",
  "share_sale_price",
  "entry_delta",
];

// A short option ties up the shares it may have to buy or deliver; a long one, its cost.
function usualBuyingPower(form: typeof emptyForm): number {
  const price = form.direction === "long" ? form.entry_price : form.strike;
  return Math.round(Number(price) * Number(form.contracts) * 10000) / 100;
}

function soldPutAssigned(form: typeof emptyForm): boolean {
  return form.status === "assigned" && form.direction === "short" && form.option_type === "put";
}

// What the trade being typed would mean, before it is saved.
function preview(form: typeof emptyForm) {
  const strike = Number(form.strike);
  const premium = Number(form.entry_price);
  const contracts = Number(form.contracts);
  if (!(strike > 0 && premium > 0 && contracts > 0)) return null;
  const cash = premium * 100 * contracts;
  const cushion = (cash - Number(form.fees)) / (100 * contracts);
  const days =
    (Date.parse(form.expiration_date) - Date.parse(form.open_date || localToday())) / 86_400_000;
  return {
    cash,
    // What the premium is of the cash it secures, per 30 days, if kept to expiry.
    perMonth:
      form.direction === "short" && days >= 0
        ? (cash - Number(form.fees)) /
          (Number(form.buying_power) || usualBuyingPower(form)) /
          (Math.max(days, 1) / 30)
        : null,
    secured: Number(form.buying_power) || usualBuyingPower(form),
    breakeven: form.option_type === "put" ? strike - cushion : strike + cushion,
  };
}

// Most trades are cash-secured puts, so a new one starts there.
function newTradeForm(): typeof emptyForm {
  return {
    ...emptyForm,
    origin: "Sunil",
    strategy: "CSP",
    option_type: "put",
    direction: "short",
    contracts: "1",
    open_date: localToday(),
  };
}

const TICKER_PATTERN = /^[A-Z]{1,5}$/;

function toForm(values: OptionTradeFields): typeof emptyForm {
  return {
    origin: values.origin,
    open_date: values.open_date,
    ticker: values.ticker,
    strategy: values.strategy,
    option_type: values.option_type,
    direction: values.direction,
    expiration_date: values.expiration_date,
    buying_power: String(values.buying_power),
    buy_price: String(values.buy_price),
    fees: String(values.fees),
    rolls_credit: String(values.rolls_credit),
    last_trade_date: values.last_trade_date,
    strike: String(values.strike),
    entry_price: String(values.entry_price),
    contracts: String(values.contracts),
    status: values.status,
    close_date: values.close_date,
    close_price: values.close_price === null ? "" : String(values.close_price),
    share_sale_price: values.share_sale_price === null ? "" : String(values.share_sale_price),
    notes: values.notes,
    entry_delta: values.entry_delta === null ? "" : String(values.entry_delta),
  };
}

function positiveNumberError(raw: string, label: string): string | undefined {
  const n = Number(raw);
  if (raw.trim() === "" || Number.isNaN(n) || n <= 0) return `${label} must be greater than 0.`;
  return undefined;
}

function nonNegativeNumberError(raw: string, label: string): string | undefined {
  if (raw.trim() === "") return undefined;
  const n = Number(raw);
  if (Number.isNaN(n) || n < 0) return `${label} cannot be negative.`;
  return undefined;
}

function validate(form: typeof emptyForm): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!form.origin.trim()) errors.origin = "Origin is required.";
  if (!form.strategy.trim()) errors.strategy = "Strategy is required.";

  const ticker = form.ticker.trim().toUpperCase();
  if (!TICKER_PATTERN.test(ticker)) errors.ticker = "Ticker must be 1-5 uppercase letters.";

  if (!form.option_type) errors.option_type = "Option type is required.";
  if (!form.direction) errors.direction = "Direction is required.";

  if (!form.open_date) errors.open_date = "Open date is required.";
  if (!form.expiration_date) errors.expiration_date = "Expiration date is required.";
  if (form.open_date && form.expiration_date && form.expiration_date < form.open_date) {
    errors.expiration_date = "Expiration date must not be before open date.";
  }

  const strikeError = positiveNumberError(form.strike, "Strike");
  if (strikeError) errors.strike = strikeError;

  const entryPriceError = positiveNumberError(form.entry_price, "Premium");
  if (entryPriceError) errors.entry_price = entryPriceError;

  const contracts = Number(form.contracts);
  if (form.contracts.trim() === "" || Number.isNaN(contracts) || contracts <= 0) {
    errors.contracts = "Contracts must be greater than 0.";
  } else if (contracts !== Math.trunc(contracts)) {
    errors.contracts = "Contracts must be a whole number.";
  }

  // These two are worked out in handleSubmit when left blank.
  if (form.buying_power.trim() !== "") {
    const buyingPowerError = positiveNumberError(form.buying_power, "Buying power");
    if (buyingPowerError) errors.buying_power = buyingPowerError;
  }

  if (form.buy_price.trim() !== "") {
    const buyPriceError = positiveNumberError(form.buy_price, "Buy price");
    if (buyPriceError) errors.buy_price = buyPriceError;
  }

  const feesError = nonNegativeNumberError(form.fees, "Fees");
  if (feesError) errors.fees = feesError;

  if (form.status === "closed") {
    if (form.close_price.trim() === "") errors.close_price = "Close price is required.";
    const closePriceError = nonNegativeNumberError(form.close_price, "Close price");
    if (closePriceError) errors.close_price = closePriceError;
  }
  if (form.entry_delta.trim() !== "" && !(Math.abs(Number(form.entry_delta)) <= 1))
    errors.entry_delta = "Delta must be between 0 and 1.";
  const saleError = nonNegativeNumberError(form.share_sale_price, "Share sale price");
  if (saleError) errors.share_sale_price = saleError;
  if (form.status !== "open" && form.close_date && form.close_date < form.open_date) {
    errors.close_date = "Close date must not be before open date.";
  }

  return errors;
}

interface OptionTradeModalProps {
  open: boolean;
  mode: "add" | "edit";
  initialValues?: OptionTradeFields;
  onClose: () => void;
  onSubmit: (row: OptionTradeFields) => Promise<void>;
  onDelete?: () => void | Promise<void>;
}

export function OptionTradeModal({
  open,
  mode,
  initialValues,
  onClose,
  onSubmit,
  onDelete,
}: OptionTradeModalProps) {
  const [form, setForm] = useState(emptyForm);
  const [customFields, setCustomFields] = useState({ origin: false, strategy: false });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  useEffect(() => {
    if (!open) return;
    const next = mode === "edit" && initialValues ? toForm(initialValues) : newTradeForm();
    setForm(next);
    setCustomFields({
      origin: next.origin !== "" && !ORIGINS.includes(next.origin),
      strategy: next.strategy !== "" && !STRATEGIES.includes(next.strategy),
    });
    setFieldErrors({});
    setSubmitting(false);
    setMoreOpen(mode === "edit");
    setConfirmingDelete(false);
    setDeleting(false);
    setDeleteError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const setField = (field: keyof typeof emptyForm, value: string) => {
    setForm((f) => ({ ...f, [field]: value }));
    setFieldErrors((errs) => ({ ...errs, [field]: "" }));
  };

  const handleClose = () => {
    setForm(emptyForm);
    setFieldErrors({});
    setSubmitting(false);
    setConfirmingDelete(false);
    onClose();
  };

  const handleSubmit = async () => {
    const errors = validate(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        origin: form.origin.trim(),
        open_date: form.open_date,
        ticker: form.ticker.trim().toUpperCase(),
        strategy: form.strategy.trim(),
        option_type: form.option_type,
        direction: form.direction,
        expiration_date: form.expiration_date,
        buying_power:
          form.buying_power.trim() === "" ? usualBuyingPower(form) : Number(form.buying_power),
        buy_price:
          form.buy_price.trim() === ""
            ? Math.round(Number(form.entry_price) * Number(form.contracts) * 10000) / 100
            : Number(form.buy_price),
        fees: form.fees.trim() === "" ? 0 : Number(form.fees),
        // Rolls are recorded now. An amount typed before that is kept as it is.
        rolls_credit: Number(form.rolls_credit),
        last_trade_date: form.last_trade_date,
        strike: Number(form.strike),
        entry_price: Number(form.entry_price),
        contracts: Number(form.contracts),
        status: form.status as TradeStatus,
        close_date: form.status === "open" ? "" : form.close_date,
        close_price: form.status === "closed" ? Number(form.close_price) : null,
        share_sale_price:
          soldPutAssigned(form) && form.share_sale_price.trim() !== ""
            ? Number(form.share_sale_price)
            : null,
        notes: form.notes.trim(),
        entry_delta: form.entry_delta.trim() === "" ? null : Math.abs(Number(form.entry_delta)),
      });
      setForm(emptyForm);
      setFieldErrors({});
    } catch (err) {
      if (err instanceof ValidationError) {
        setFieldErrors(err.fieldErrors);
      } else {
        setFieldErrors({ _global: "Something went wrong. Please try again." });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setDeleteError("");
    try {
      await onDelete?.();
    } catch {
      setDeleteError("Couldn't delete. Please try again.");
    } finally {
      setDeleting(false);
    }
  };

  const summary = preview(form);
  const title = mode === "edit" ? "Edit Trade" : "Add Trade";
  const submitLabel = mode === "edit" ? "Save" : "Add Trade";
  const inputClass = (field: string) =>
    fieldErrors[field] ? "modal-input modal-input-invalid" : "modal-input";
  const fieldError = (field: string) =>
    fieldErrors[field] ? <div className="modal-field-error">{fieldErrors[field]}</div> : null;

  const setStatus = (status: string) => {
    setForm((f) => ({
      ...f,
      status,
      close_date:
        status === "open"
          ? ""
          : f.close_date || (status === "closed" ? localToday() : f.expiration_date),
    }));
    setFieldErrors((errs) => ({ ...errs, status: "" }));
  };

  const textField = (
    field: keyof typeof emptyForm,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <div className="modal-field">
      <label className="modal-field-label" htmlFor={`trade-${field}`}>
        {label}
      </label>
      <input
        id={`trade-${field}`}
        className={inputClass(field)}
        value={form[field]}
        onChange={(e) => setField(field, e.target.value)}
        {...props}
      />
      {fieldError(field)}
    </div>
  );

  const numberField = (field: keyof typeof emptyForm, label: string, placeholder = "0.00") =>
    textField(field, label, { type: "number", placeholder });

  const selectField = (
    field: keyof typeof emptyForm,
    label: string,
    options: [string, string][],
    onChange: (value: string) => void = (value) => setField(field, value),
  ) => (
    <div className="modal-field">
      <label className="modal-field-label" htmlFor={`trade-${field}`}>
        {label}
      </label>
      <select
        id={`trade-${field}`}
        className={inputClass(field)}
        value={form[field]}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
      {fieldError(field)}
    </div>
  );

  // A dropdown of the usual values, with a text box for anything else.
  const choiceField = (field: "origin" | "strategy", label: string, choices: string[]) => {
    const custom = customFields[field];
    return (
      <div className="modal-field">
        <label className="modal-field-label" htmlFor={`trade-${field}`}>
          {label}
        </label>
        <select
          id={`trade-${field}`}
          className={inputClass(field)}
          value={custom ? OTHER : form[field]}
          onChange={(e) => {
            const other = e.target.value === OTHER;
            setCustomFields((c) => ({ ...c, [field]: other }));
            setField(field, other ? "" : e.target.value);
          }}
        >
          {choices.map((choice) => (
            <option key={choice} value={choice}>
              {choice}
            </option>
          ))}
          <option value={OTHER}>Other…</option>
        </select>
        {custom && (
          <input
            aria-label={`Other ${label.toLowerCase()}`}
            className={inputClass(field)}
            value={form[field]}
            onChange={(e) => setField(field, e.target.value)}
          />
        )}
        {fieldError(field)}
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && handleClose()}>
      <DialogContent
        aria-label={title}
        // A stray click must not throw away what has been typed; Cancel, X and Esc still close.
        onInteractOutside={(e) => e.preventDefault()}
        className="max-w-[520px] gap-[22px] rounded-[24px] border-[var(--color-line-strong)] bg-[var(--color-surface)] px-8 pt-[30px] pb-7 shadow-[0_30px_70px_-20px_rgba(0,0,0,0.6)]"
      >
        {confirmingDelete ? (
          <>
            <DialogHeader>
              <DialogTitle className="text-[20px] font-[650] tracking-[-0.01em] text-[var(--color-heading)]">
                Delete Trade
              </DialogTitle>
            </DialogHeader>

            <div className="modal-fields">
              <p className="text-sm text-muted-foreground">
                Delete this trade? This can&apos;t be undone.
              </p>
              {deleteError && (
                <div role="alert" className="modal-error">
                  {deleteError}
                </div>
              )}
            </div>

            <DialogFooter className="m-0 flex-row justify-end gap-[10px] rounded-none border-t-0 bg-transparent p-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setConfirmingDelete(false);
                  setDeleteError("");
                }}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={deleting}
                onClick={handleDelete}
              >
                Delete
              </Button>
            </DialogFooter>
          </>
        ) : (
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
              <div className="type-buttons" role="group" aria-label="Trade type">
                {TYPES.map((type) => {
                  const active =
                    form.direction === type.direction && form.option_type === type.option_type;
                  return (
                    <button
                      key={type.label}
                      type="button"
                      className={`trade-filter ${active ? "active" : ""}`}
                      aria-pressed={active}
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          direction: type.direction,
                          option_type: type.option_type,
                          // Follow the type unless a strategy of your own is typed in.
                          strategy: customFields.strategy ? f.strategy : type.strategy,
                        }))
                      }
                    >
                      {type.label}
                    </button>
                  );
                })}
              </div>
              <div className="modal-field-row">
                {textField("ticker", "Ticker", {
                  autoFocus: true,
                  placeholder: "AAPL",
                  className: `${inputClass("ticker")} modal-input-ticker`,
                  onChange: (e) => setField("ticker", e.target.value.toUpperCase()),
                })}
                {numberField("contracts", "Contracts", "0")}
              </div>
              <div className="modal-field-row">
                {numberField("strike", "Strike")}
                {textField("expiration_date", "Expiration", { type: "date" })}
              </div>
              <div className="modal-field-row">
                {numberField("entry_price", "Premium per share")}
                {numberField("fees", "Fees")}
              </div>

              {summary && (
                <p className="form-preview">
                  {form.direction === "long" ? "You pay " : "You collect "}
                  <b>{fmtUSD(summary.cash)}</b> · secures <b>{fmtUSD(summary.secured)}</b> ·
                  breakeven <b>{fmtUSD(summary.breakeven)}</b>
                  {summary.perMonth !== null && (
                    <>
                      {" "}
                      · <b>{(summary.perMonth * 100).toFixed(1)}%</b> a month if kept to expiry
                    </>
                  )}
                </p>
              )}
              {mode === "add" && TICKER_PATTERN.test(form.ticker) && (
                <NewTradeContext ticker={form.ticker} expiry={form.expiration_date} />
              )}

              <div className="modal-field">
                <label className="modal-field-label" htmlFor="trade-notes">
                  Why this trade (optional)
                </label>
                <textarea
                  id="trade-notes"
                  rows={2}
                  maxLength={2000}
                  className={inputClass("notes")}
                  value={form.notes}
                  onChange={(e) => setField("notes", e.target.value)}
                />
                {fieldError("notes")}
              </div>

              <details
                className="modal-more"
                open={moreOpen || MORE_FIELDS.some((field) => fieldErrors[field])}
                onToggle={(e) => setMoreOpen(e.currentTarget.open)}
              >
                <summary>More details</summary>
                <div className="modal-fields pt-3">
                  <div className="modal-field-row">
                    {textField("open_date", "Open Date", { type: "date" })}
                    {choiceField("origin", "Origin", ORIGINS)}
                  </div>
                  <div className="modal-field-row">
                    {choiceField("strategy", "Strategy", STRATEGIES)}
                    {numberField("buying_power", "Buying Power", "from strike")}
                  </div>
                  <div className="modal-field-row">
                    {numberField("buy_price", "Buy Price (first premium, $)", "from premium")}
                    {numberField(
                      "entry_delta",
                      "Delta at entry",
                      mode === "add" ? "from TWS" : "0.00",
                    )}
                  </div>
                  <div className="modal-field-row">
                    {selectField(
                      "status",
                      "Status",
                      [
                        ["open", "Open"],
                        ["closed", "Closed"],
                        ["expired", "Expired"],
                        ["assigned", "Assigned"],
                      ],
                      setStatus,
                    )}
                  </div>
                  {form.status !== "open" && (
                    <div className="modal-field-row">
                      {textField("close_date", "Close Date", { type: "date" })}
                      {form.status === "closed" &&
                        numberField("close_price", "Close Price (per share)")}
                      {soldPutAssigned(form) &&
                        numberField("share_sale_price", "Shares sold at (per share)")}
                    </div>
                  )}
                </div>
              </details>

              {fieldErrors._global && <div className="modal-error">{fieldErrors._global}</div>}
            </div>

            <DialogFooter className="m-0 flex-row justify-end gap-[10px] rounded-none border-t-0 bg-transparent p-0 sm:justify-between">
              {mode === "edit" ? (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => setConfirmingDelete(true)}
                >
                  Delete
                </Button>
              ) : (
                <span />
              )}
              <div className="flex gap-[10px]">
                <Button type="button" variant="outline" onClick={handleClose}>
                  Cancel
                </Button>
                <Button type="submit" variant="brand" disabled={submitting}>
                  {submitLabel}
                </Button>
              </div>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
