import { useEffect, useState } from "react";
import { toast } from "sonner";
import { getIbkrSettings, saveIbkrSettings, testIbkrConnection, ValidationError } from "../api";
import { ClosingRulesForm } from "./ClosingRulesForm";
import { Button } from "./ui/button";
import type { ConnectionTest, IbkrSettings } from "../types";

type Form = {
  host: string;
  port: string;
  client_id: string;
  flex_query_id: string;
  flex_token: string;
};

function toForm(s: IbkrSettings): Form {
  return {
    host: s.host,
    port: String(s.port),
    client_id: String(s.client_id),
    flex_query_id: s.flex_query_id,
    flex_token: "",
  };
}

export function SettingsView({ onRulesSaved }: { onRulesSaved?: () => void }) {
  const [saved, setSaved] = useState<IbkrSettings | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<ConnectionTest | null>(null);

  useEffect(() => {
    getIbkrSettings()
      .then((settings) => {
        setSaved(settings);
        setForm(toForm(settings));
      })
      .catch(() => setErrors({ _global: "Could not load the settings." }));
  }, []);

  if (!saved || !form) {
    return errors._global ? <div className="modal-error">{errors._global}</div> : null;
  }

  const setField = (field: keyof Form, value: string) => {
    setForm({ ...form, [field]: value });
    setErrors({});
    setTest(null);
  };

  const runTest = async () => {
    setTesting(true);
    setTest(null);
    try {
      setTest(
        await testIbkrConnection({
          host: form.host,
          port: Number(form.port),
          client_id: Number(form.client_id),
        }),
      );
    } catch (err) {
      if (err instanceof ValidationError) setErrors(err.fieldErrors);
      else setTest({ ok: false, message: "Could not run the test." });
    } finally {
      setTesting(false);
    }
  };

  // A token left blank keeps the saved one; only "Remove token" sends "".
  const save = async (token: string | null, message: string) => {
    setBusy(true);
    try {
      const next = await saveIbkrSettings({
        host: form.host,
        port: Number(form.port),
        client_id: Number(form.client_id),
        flex_query_id: form.flex_query_id,
        flex_token: token,
      });
      setSaved(next);
      setForm(toForm(next));
      setErrors({});
      toast(message);
    } catch (err) {
      if (err instanceof ValidationError) setErrors(err.fieldErrors);
      else setErrors({ _global: err instanceof Error ? err.message : "Could not save." });
    } finally {
      setBusy(false);
    }
  };

  const field = (
    name: keyof Form,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <div className="modal-field">
      <label className="modal-field-label" htmlFor={`settings-${name}`}>
        {label}
      </label>
      <input
        id={`settings-${name}`}
        className={errors[name] ? "modal-input modal-input-invalid" : "modal-input"}
        value={form[name]}
        onChange={(e) => setField(name, e.target.value)}
        autoComplete="off"
        spellCheck={false}
        {...props}
      />
      {errors[name] && <div className="modal-field-error">{errors[name]}</div>}
    </div>
  );

  return (
    <>
      <form
        className="settings-panel"
        onSubmit={(e) => {
          e.preventDefault();
          save(form.flex_token.trim() || null, "Settings saved!");
        }}
      >
        <fieldset className="modal-group">
          <legend>Live prices (TWS or IB Gateway)</legend>
          <p className="refresh-caption">
            TWS must be open with its API enabled. TWS uses port 7496 (paper 7497), IB Gateway 4001
            (paper 4002).
          </p>
          <div className="modal-field-row">
            {field("host", "Host")}
            {field("port", "Port", { type: "number" })}
          </div>
          <div className="modal-field-row">
            {field("client_id", "Client ID", { type: "number" })}
          </div>
          <div className="flex items-center gap-3">
            <Button type="button" variant="outline" disabled={testing} onClick={runTest}>
              {testing ? "Testing…" : "Test connection"}
            </Button>
            {test && (
              <span role="status" className={`text-[13px] ${test.ok ? "positive" : "negative"}`}>
                {test.message}
              </span>
            )}
          </div>
        </fieldset>

        <fieldset className="modal-group">
          <legend>Trade import (Flex Web Service)</legend>
          <p className="refresh-caption">
            In IBKR Client Portal, open Performance &amp; Reports, then Flex Queries. Create an
            Activity Flex Query and turn on the Flex Web Service to get a token.
          </p>
          <div className="modal-field-row">
            {field("flex_query_id", "Query ID")}
            {field("flex_token", "Token", {
              type: "password",
              autoComplete: "new-password",
              disabled: !saved.secure_storage,
              placeholder: saved.has_flex_token ? "Saved. Type to replace it." : "",
            })}
          </div>
          <p className="refresh-caption">
            {saved.secure_storage
              ? "The token is kept in your Mac's Keychain, never in a file, and is not shown again."
              : "This computer has no keychain Folio can use, so the token cannot be saved."}
          </p>
        </fieldset>

        {errors._global && <div className="modal-error">{errors._global}</div>}

        <div className="flex justify-end gap-[10px]">
          {saved.has_flex_token && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => save("", "Token removed!")}
            >
              Remove token
            </Button>
          )}
          <Button type="submit" variant="brand" disabled={busy}>
            Save
          </Button>
        </div>
      </form>
      <ClosingRulesForm onSaved={onRulesSaved} />
    </>
  );
}
