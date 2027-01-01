import { useEffect, useState } from "react";
import { toast } from "sonner";
import { getAlertSettings, saveAlertSettings, ValidationError } from "../api";
import { Button } from "./ui/button";
import type { AlertSettings } from "../types";

const FIELDS: { name: keyof AlertSettings; label: string; step?: string }[] = [
  { name: "early_profit_pct", label: "Early target (% earned)" },
  { name: "early_days", label: "Early means within (days)" },
  { name: "profit_pct", label: "Target at any time (% earned)" },
  { name: "review_days", label: "Days-left reminder (0 is off)" },
  { name: "near_expiry_days", label: "Near expiry (days)" },
  { name: "low_extrinsic", label: "Exercise risk time value ($)", step: "0.01" },
];

type Form = Record<keyof AlertSettings, string>;

function toForm(s: AlertSettings): Form {
  return Object.fromEntries(FIELDS.map(({ name }) => [name, String(s[name])])) as Form;
}

export function ClosingRulesForm({ onSaved }: { onSaved?: () => void }) {
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getAlertSettings()
      .then((settings) => setForm(toForm(settings)))
      .catch(() => setErrors({ _global: "Could not load the closing rules." }));
  }, []);

  if (!form) {
    return errors._global ? <div className="modal-error">{errors._global}</div> : null;
  }

  const save = async () => {
    // Number("") is 0, which would silently switch a rule off.
    const blank = FIELDS.filter(({ name }) => !form[name].trim());
    if (blank.length) {
      setErrors(Object.fromEntries(blank.map(({ name }) => [name, "Enter a number"])));
      return;
    }
    setBusy(true);
    try {
      const fields = Object.fromEntries(FIELDS.map(({ name }) => [name, Number(form[name])]));
      setForm(toForm(await saveAlertSettings(fields as unknown as AlertSettings)));
      setErrors({});
      toast("Closing rules saved!");
      onSaved?.();
    } catch (err) {
      if (err instanceof ValidationError) setErrors(err.fieldErrors);
      else setErrors({ _global: "Could not save." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="settings-panel"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <fieldset className="modal-group">
        <legend>Needs action rules</legend>
        <p className="refresh-caption">
          A position is suggested for closing once its latest leg has earned the early target soon
          after you sold it, or the higher target at any time.
        </p>
        <div className="modal-field-row">
          {FIELDS.map(({ name, label, step }) => (
            <div className="modal-field" key={name}>
              <label className="modal-field-label" htmlFor={`rules-${name}`}>
                {label}
              </label>
              <input
                id={`rules-${name}`}
                type="number"
                step={step}
                className={errors[name] ? "modal-input modal-input-invalid" : "modal-input"}
                value={form[name]}
                onChange={(e) => {
                  setForm({ ...form, [name]: e.target.value });
                  setErrors({});
                }}
              />
              {errors[name] && <div className="modal-field-error">{errors[name]}</div>}
            </div>
          ))}
        </div>
      </fieldset>
      {errors._global && <div className="modal-error">{errors._global}</div>}
      <div className="flex justify-end">
        <Button type="submit" variant="brand" disabled={busy}>
          Save rules
        </Button>
      </div>
    </form>
  );
}
