import type {
  AlertSettings,
  Company,
  ConnectionTest,
  EventsResponse,
  ExposureResponse,
  IndustryResponse,
  PremiumResponse,
  TickerEvents,
  ResultsResponse,
  RollCandidates,
  Holding,
  HoldingsResponse,
  IbkrSettings,
  IbkrSettingsFields,
  ImportPreview,
  ImportResult,
  ImportSelection,
  StockTransaction,
  StockTransactionFields,
  OptionTrade,
  OptionRollFields,
  OptionTradeFields,
  OptionTradesResponse,
} from "./types";

export class ValidationError extends Error {
  fieldErrors: Record<string, string>;

  constructor(fieldErrors: Record<string, string>) {
    super("Validation failed");
    this.fieldErrors = fieldErrors;
  }
}

async function parseValidationError(res: Response): Promise<never> {
  if (res.status === 422) {
    const body = await res.json();
    const fieldErrors: Record<string, string> = {};
    for (const err of body.detail ?? []) {
      const field = err.loc?.[err.loc.length - 1];
      if (typeof field === "string") fieldErrors[field] = err.msg;
    }
    throw new ValidationError(fieldErrors);
  }
  throw new Error(`Request failed: ${res.status}`);
}

type HoldingFields = Pick<
  Holding,
  "company_name" | "ticker" | "shares_owned" | "avg_price" | "fees"
>;

export async function getHoldings(): Promise<HoldingsResponse> {
  const res = await fetch("/api/holdings");
  if (!res.ok) throw new Error(`GET /api/holdings failed: ${res.status}`);
  return res.json();
}

export async function createHolding(fields: HoldingFields): Promise<Omit<Holding, "clientKey">> {
  const res = await fetch("/api/holdings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
  if (!res.ok) return parseValidationError(res);
  return res.json();
}

export async function updateHolding(
  id: number,
  fields: HoldingFields,
): Promise<Omit<Holding, "clientKey">> {
  const res = await fetch(`/api/holdings/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
  if (!res.ok) return parseValidationError(res);
  return res.json();
}

export async function deleteHolding(id: number): Promise<void> {
  const res = await fetch(`/api/holdings/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`DELETE /api/holdings/${id} failed: ${res.status}`);
}

export async function getOptionTrades(): Promise<OptionTradesResponse> {
  const res = await fetch("/api/options-trades");
  if (!res.ok) throw new Error(`GET /api/options-trades failed: ${res.status}`);
  return res.json();
}

export async function createOptionTrade(
  fields: OptionTradeFields,
): Promise<Omit<OptionTrade, "clientKey">> {
  const res = await fetch("/api/options-trades", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
  if (!res.ok) return parseValidationError(res);
  return res.json();
}

export async function updateOptionTrade(
  id: number,
  fields: OptionTradeFields,
): Promise<Omit<OptionTrade, "clientKey">> {
  const res = await fetch(`/api/options-trades/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
  if (!res.ok) return parseValidationError(res);
  return res.json();
}

export async function deleteOptionTrade(id: number): Promise<void> {
  const res = await fetch(`/api/options-trades/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`DELETE /api/options-trades/${id} failed: ${res.status}`);
}

export async function getIbkrSettings(): Promise<IbkrSettings> {
  const res = await fetch("/api/settings/ibkr");
  if (!res.ok) throw new Error(`GET /api/settings/ibkr failed: ${res.status}`);
  return res.json();
}

export async function saveIbkrSettings(fields: IbkrSettingsFields): Promise<IbkrSettings> {
  const res = await fetch("/api/settings/ibkr", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
  if (res.status === 503) throw new Error((await res.json()).detail);
  if (!res.ok) return parseValidationError(res);
  return res.json();
}

export async function getExposure(): Promise<ExposureResponse> {
  const res = await fetch("/api/insights/exposure");
  if (!res.ok) throw new Error(`GET /api/insights/exposure failed: ${res.status}`);
  return res.json();
}

export async function getIndustries(): Promise<IndustryResponse> {
  const res = await fetch("/api/insights/industries");
  if (!res.ok) throw new Error(`GET /api/insights/industries failed: ${res.status}`);
  return res.json();
}

export async function createOptionRoll(
  tradeId: number,
  fields: OptionRollFields,
): Promise<Omit<OptionTrade, "clientKey">> {
  const res = await fetch(`/api/options-trades/${tradeId}/rolls`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
  if (!res.ok) return parseValidationError(res);
  return res.json();
}

export async function undoOptionRoll(
  tradeId: number,
  rollId: number,
): Promise<Omit<OptionTrade, "clientKey">> {
  const res = await fetch(`/api/options-trades/${tradeId}/rolls/${rollId}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`Undo roll failed: ${res.status}`);
  return res.json();
}

export async function getRollCandidates(tradeId: number): Promise<RollCandidates> {
  const res = await fetch(`/api/options-trades/${tradeId}/roll-candidates`);
  // These carry a message written for the user.
  if ([409, 503].includes(res.status)) throw new Error((await res.json()).detail);
  if (!res.ok) throw new Error("Could not get strikes. Please try again.");
  return res.json();
}

async function postImport<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`/api/import/ibkr${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  // These carry a message written for the user.
  if ([409, 502, 503].includes(res.status)) throw new Error((await res.json()).detail);
  if (!res.ok) return parseValidationError(res);
  return res.json();
}

/** Without a start date, reads from where the last import did. */
export function previewIbkrImport(startDate?: string): Promise<ImportPreview> {
  return postImport("/preview", { start_date: startDate ?? null });
}

export function runIbkrImport(selection: ImportSelection): Promise<ImportResult> {
  return postImport("", selection);
}

export async function getStockTransactions(): Promise<StockTransaction[]> {
  const res = await fetch("/api/stock-transactions");
  if (!res.ok) throw new Error(`GET /api/stock-transactions failed: ${res.status}`);
  return res.json();
}

/** Adds an entry, or replaces the one with this id. */
export async function saveStockTransaction(
  fields: StockTransactionFields,
  id?: number,
): Promise<StockTransaction> {
  const res = await fetch(`/api/stock-transactions${id === undefined ? "" : `/${id}`}`, {
    method: id === undefined ? "POST" : "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
  if (!res.ok) return parseValidationError(res);
  return res.json();
}

export async function deleteStockTransaction(id: number): Promise<void> {
  const res = await fetch(`/api/stock-transactions/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`DELETE /api/stock-transactions/${id} failed: ${res.status}`);
}

export async function getPremium(): Promise<PremiumResponse> {
  const res = await fetch("/api/insights/premium");
  if (!res.ok) throw new Error(`GET /api/insights/premium failed: ${res.status}`);
  return res.json();
}

export async function getResults(): Promise<ResultsResponse> {
  const res = await fetch("/api/insights/results");
  if (!res.ok) throw new Error(`GET /api/insights/results failed: ${res.status}`);
  return res.json();
}

export async function getCompany(ticker: string): Promise<Company> {
  const res = await fetch(`/api/companies/${ticker}`);
  if (!res.ok) throw new Error(`GET /api/companies/${ticker} failed: ${res.status}`);
  return res.json();
}

export async function getTickerEvents(ticker: string): Promise<TickerEvents> {
  const res = await fetch(`/api/events/${ticker}`);
  if (!res.ok) throw new Error(`GET /api/events/${ticker} failed: ${res.status}`);
  return res.json();
}

export async function getEvents(): Promise<EventsResponse> {
  const res = await fetch("/api/events");
  if (!res.ok) throw new Error(`GET /api/events failed: ${res.status}`);
  return res.json();
}

export async function testIbkrConnection(fields: {
  host: string;
  port: number;
  client_id: number;
}): Promise<ConnectionTest> {
  const res = await fetch("/api/settings/ibkr/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
  if (!res.ok) return parseValidationError(res);
  return res.json();
}

export async function getAlertSettings(): Promise<AlertSettings> {
  const res = await fetch("/api/settings/alerts");
  if (!res.ok) throw new Error(`GET /api/settings/alerts failed: ${res.status}`);
  return res.json();
}

export async function saveAlertSettings(fields: AlertSettings): Promise<AlertSettings> {
  const res = await fetch("/api/settings/alerts", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
  if (!res.ok) return parseValidationError(res);
  return res.json();
}
