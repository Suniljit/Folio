export interface Holding {
  id: number | null;
  clientKey: string;
  company_name: string;
  ticker: string;
  shares_owned: number;
  avg_price: number;
  fees: number;
  current_price: number | null;
  total_cost: number;
  market_value: number | null;
  unrealized_pl: number | null;
  unrealized_pct: number | null;
  // Since the previous close: per share, as a fraction, and on all the shares.
  day_change: number | null;
  day_change_pct: number | null;
  day_value_change: number | null;
}

export interface Totals {
  // market_value and unrealized_pl cover priced holdings only; null if none are priced.
  market_value: number | null;
  total_cost: number;
  unrealized_pl: number | null;
  unpriced_count: number;
  day_change: number | null;
  day_change_pct: number | null;
  // Holdings left out of the day's change.
  day_unknown_count: number;
}

export interface HoldingsResponse {
  holdings: Omit<Holding, "clientKey">[];
  totals: Totals;
}

export type TradeStatus = "open" | "closed" | "expired" | "assigned";

export type ActionFlag =
  | "exercise_risk"
  | "past_strike"
  | "profit_target"
  | "near_expiry"
  | "review_window"
  // Added in the browser from the earnings dates, which load separately from prices.
  | "earnings";

export interface OptionRollFields {
  roll_date: string;
  assigned: boolean;
  buyback_price: number | null;
  share_sale_price: number | null;
  new_strike: number;
  new_expiration: string;
  new_premium: number;
  fees: number;
}

export interface OptionRoll extends OptionRollFields {
  id: number;
  contracts: number;
  old_strike: number;
  old_expiration: string;
  old_premium: number;
  net: number;
}

export interface RollCandidate {
  expiration_date: string;
  strike: number;
  // Per share.
  premium: number;
  // False when the price is an older one, not the middle of a bid and ask.
  live: boolean;
  delta: number | null;
  // Dollars for the whole roll, before fees.
  net_credit: number;
  breakeven: number;
  days_later: number;
}

export interface RollCandidates {
  buyback_price: number;
  buyback_live: boolean;
  candidates: RollCandidate[];
}

export interface OptionTrade {
  id: number | null;
  clientKey: string;
  origin: string;
  open_date: string;
  ticker: string;
  strategy: string;
  option_type: string;
  direction: string;
  expiration_date: string;
  buying_power: number;
  buy_price: number;
  fees: number;
  rolls_credit: number;
  last_trade_date: string;
  strike: number;
  entry_price: number;
  contracts: number;
  status: TradeStatus;
  close_date: string;
  close_price: number | null;
  // Assigned sold puts only, per share.
  share_sale_price: number | null;
  entry_value: number;
  remaining_dte: number;
  current_price: number | null;
  pl_open: number | null;
  pct_pl: number | null;
  total_pl: number | null;
  roi: number | null;
  // Finished trades only.
  return_per_month: number | null;
  underlying_price: number | null;
  delta: number | null;
  theta: number | null;
  extrinsic_value: number | null;
  // Open sold options only: time value left in dollars, and per month on buying power.
  premium_left: number | null;
  premium_left_per_month: number | null;
  flags: ActionFlag[];
  rolls: OptionRoll[];
  total_rolls_credit: number;
  total_fees: number;
  pct_of_premium: number | null;
  breakeven: number | null;
  strike_distance: number | null;
}

export type OptionTradeFields = Pick<
  OptionTrade,
  | "origin"
  | "open_date"
  | "ticker"
  | "strategy"
  | "option_type"
  | "direction"
  | "expiration_date"
  | "buying_power"
  | "buy_price"
  | "fees"
  | "rolls_credit"
  | "last_trade_date"
  | "strike"
  | "entry_price"
  | "contracts"
  | "status"
  | "close_date"
  | "close_price"
  | "share_sale_price"
>;

export interface OptionTradesResponse {
  option_trades: Omit<OptionTrade, "clientKey">[];
  ibkr_connected: boolean;
}

export interface IbkrSettings {
  host: string;
  port: number;
  client_id: number;
  flex_query_id: string;
  has_flex_token: boolean;
  secure_storage: boolean;
}

export type IbkrSettingsFields = Pick<
  IbkrSettings,
  "host" | "port" | "client_id" | "flex_query_id"
> & {
  // null keeps the saved token, "" removes it.
  flex_token: string | null;
};

export interface AlertSettings {
  early_profit_pct: number;
  early_days: number;
  profit_pct: number;
  review_days: number;
  near_expiry_days: number;
  low_extrinsic: number;
}

export interface ConnectionTest {
  ok: boolean;
  message: string;
}

export interface ImportCandidate {
  key: string;
  action: "new" | "update" | "imported" | "review";
  possible_duplicate: boolean;
  ticker: string;
  option_type: string;
  direction: string;
  strike: number;
  expiration_date: string;
  open_date: string;
  contracts: number;
  buy_price: number;
  status: TradeStatus;
  roll_count: number;
}

export interface HoldingCandidate {
  ticker: string;
  action: "new" | "update" | "unchanged" | "remove" | "review";
  shares: number | null;
  avg_price: number | null;
  current_shares: number | null;
  current_avg_price: number | null;
}

export interface StockTransactionFields {
  ticker: string;
  date: string;
  side: "buy" | "sell";
  shares: number;
  price: number;
  fees: number;
}

export interface StockTransaction extends StockTransactionFields {
  id: number;
  note: string;
  imported: boolean;
  /** Paid for a buy or received for a sale, fees included. */
  amount: number;
}

export interface StockCandidate {
  ticker: string;
  date: string;
  side: "buy" | "sell";
  shares: number;
  price: number;
  possible_duplicate: boolean;
}

export interface ImportPreview {
  trades: ImportCandidate[];
  holdings: HoldingCandidate[];
  stock_transactions: StockCandidate[];
  warnings: string[];
  start_date: string;
  end_date: string;
}

export interface ImportSelection {
  keys: string[];
  origin: string;
  origins: Record<string, string>;
  holdings: string[];
  history: boolean;
}

export interface ImportResult {
  created: number;
  updated: number;
  holdings: number;
  history: number;
}

export interface TickerExposure {
  ticker: string;
  shares_value: number | null;
  put_obligation: number;
  buying_power: number;
  exposure: number | null;
  share_of_total: number | null;
}

export interface ExposureResponse {
  tickers: TickerExposure[];
  // Leaves out the tickers listed in unpriced_tickers.
  total_exposure: number;
  total_put_obligation: number;
  total_buying_power: number;
  unpriced_tickers: string[];
}

export interface IndustryExposure {
  // Empty when no industry is known.
  industry: string;
  tickers: string[];
  exposure: number | null;
  share_of_total: number | null;
}

export interface IndustryResponse {
  industries: IndustryExposure[];
}

export interface PremiumMonth {
  month: string; // YYYY-MM
  by_ticker: Record<string, number>;
  total: number;
}

export interface PremiumResponse {
  tickers: string[];
  months: PremiumMonth[];
  // Roll credit typed in by hand on a trade, which has no date.
  undated: Record<string, number>;
  undated_total: number;
  totals_by_ticker: Record<string, number>;
  total: number;
}

export interface ResultGroup {
  label: string; // "Total", YYYY-MM, ticker or origin
  trades: number;
  wins: number;
  unsold: number; // assigned puts with no share sale price
  pl: number;
  return_per_month: number | null;
}

/** One day on which trades finished; `total` is the running profit up to then. */
export interface ProfitPoint {
  date: string;
  pl: number;
  total: number;
}

export interface ResultsResponse {
  running: ProfitPoint[];
  average_win: number | null;
  average_loss: number | null;
  average_days_held: number | null;
  total: ResultGroup;
  by_month: ResultGroup[];
  by_ticker: ResultGroup[];
  by_origin: ResultGroup[];
}

export interface Company {
  // Empty when nothing is known about the ticker.
  industry: string;
  description: string;
}

// Upcoming dates only; null when none is known. available is false if the lookup failed.
export interface TickerEvents {
  earnings_date: string | null;
  earnings_estimated: boolean;
  ex_dividend_date: string | null;
  available: boolean;
}

export interface EventsResponse {
  events: Record<string, TickerEvents>;
}
