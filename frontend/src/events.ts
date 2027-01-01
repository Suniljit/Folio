import { createContext, useContext } from "react";
import { shortDate } from "./trades";
import type { TickerEvents } from "./types";

export const EventsContext = createContext<Record<string, TickerEvents>>({});

export function useTickerEvents(ticker: string): TickerEvents | undefined {
  return useContext(EventsContext)[ticker.toUpperCase()];
}

export function earningsText(events: TickerEvents | undefined, withYear = false): string | null {
  if (!events?.earnings_date) return null;
  const estimate = events.earnings_estimated ? " (est.)" : "";
  return shortDate(events.earnings_date, withYear) + estimate;
}
