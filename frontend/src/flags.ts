import type { ActionFlag, OptionTrade } from "./types";

export function flagLabel(flag: ActionFlag, trade: OptionTrade): string {
  switch (flag) {
    case "exercise_risk":
      return "exercise risk";
    case "past_strike":
      return trade.option_type === "call" ? "above strike" : "below strike";
    case "profit_target":
      return "profit target";
    case "near_expiry":
      return "near expiry";
  }
}
