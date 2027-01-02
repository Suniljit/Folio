import { fmtUSD } from "./format";
import type { OptionTrade, OptionTradeFields } from "./types";

export function contractName(t: OptionTrade): string {
  return `${t.ticker} ${t.strike} ${t.option_type === "call" ? "C" : "P"}`;
}

/** What the whole position gains or loses per day; IBKR quotes theta per share. */
export function positionTheta(t: OptionTrade): number | null {
  if (t.theta === null) return null;
  return t.theta * 100 * (t.direction === "short" ? -t.contracts : t.contracts);
}

export function shortDate(iso: string, withYear = false): string {
  const parsed = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(withYear && { year: "numeric" }),
  });
}

/** The stored fields of a trade, as the API takes them back. */
export function tradeFields(t: OptionTrade): OptionTradeFields {
  return {
    origin: t.origin,
    open_date: t.open_date,
    ticker: t.ticker,
    strategy: t.strategy,
    option_type: t.option_type,
    direction: t.direction,
    expiration_date: t.expiration_date,
    buying_power: t.buying_power,
    buy_price: t.buy_price,
    fees: t.fees,
    rolls_credit: t.rolls_credit,
    last_trade_date: t.last_trade_date,
    strike: t.strike,
    entry_price: t.entry_price,
    contracts: t.contracts,
    status: t.status,
    close_date: t.close_date,
    close_price: t.close_price,
    share_sale_price: t.share_sale_price,
    notes: t.notes,
    entry_delta: t.entry_delta,
  };
}

/** What holding on could still earn, or null when there is no price to judge by. */
export function leftToEarn(t: OptionTrade): string | null {
  if (t.premium_left === null) return null;
  const rate =
    t.premium_left_per_month === null
      ? ""
      : ` (${(t.premium_left_per_month * 100).toFixed(1)}% a month)`;
  return `${fmtUSD(t.premium_left)}${rate}`;
}
