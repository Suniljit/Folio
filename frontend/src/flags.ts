import type { ActionFlag, OptionTrade, TickerEvents } from "./types";

/** Flags an open option whose company reports on or before expiry. */
export function withEarningsFlag(
  trade: OptionTrade,
  events: Record<string, TickerEvents>,
): OptionTrade {
  const earnings = events[trade.ticker.toUpperCase()]?.earnings_date;
  if (trade.status !== "open" || trade.remaining_dte < 0) return trade;
  if (!earnings || earnings > trade.expiration_date) return trade;
  return { ...trade, flags: [...trade.flags, "earnings"] };
}

// Red for danger, green for a gain to take, amber for the rest.
export function flagClass(flag: ActionFlag): string {
  const tone = flag === "exercise_risk" ? "danger" : flag === "profit_target" ? "good" : "warning";
  return `status-badge status-badge-${tone}`;
}

export function flagLabel(flag: ActionFlag, trade: OptionTrade): string {
  switch (flag) {
    case "exercise_risk":
      return "exercise risk";
    case "past_strike":
      return trade.option_type === "call" ? "above strike" : "below strike";
    case "profit_target": {
      // The flag judges the latest leg, while the Of premium column counts every roll.
      const rolled = trade.rolls.length > 0 || trade.rolls_credit !== 0;
      const share = trade.pct_pl === null ? "" : `${Math.round(trade.pct_pl * 100)}% `;
      return `${rolled ? "leg " : ""}${share}earned`;
    }
    case "near_expiry":
      return "near expiry";
    case "review_window":
      return `${trade.remaining_dte} days left`;
    case "earnings":
      return "earnings before expiry";
  }
}
