import { useEffect, useState } from "react";
import { getPremium } from "./api";
import { localToday } from "./lib/utils";

const REFRESH_INTERVAL_MS = 30_000;

const monthName = (month: string) =>
  new Date(`${month}-01T00:00:00`).toLocaleDateString("en-US", { month: "long" });

export interface CashCollected {
  month: string;
  amount: number;
  previousMonth: string;
  previousAmount: number;
}

/** Net premium moved this month and last, or null until it has loaded. */
export function useCashCollected(): CashCollected | null {
  const [totals, setTotals] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { months } = await getPremium();
        if (active) setTotals(Object.fromEntries(months.map((m) => [m.month, m.total])));
      } catch {
        // Keep what is shown; the tile reads n/a if nothing ever arrived.
      }
    };
    load();
    const interval = window.setInterval(load, REFRESH_INTERVAL_MS);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  if (!totals) return null;
  const month = localToday().slice(0, 7);
  const [year, number] = month.split("-").map(Number);
  const previous =
    number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, "0")}`;
  return {
    month: monthName(month),
    amount: totals[month] ?? 0,
    previousMonth: monthName(previous),
    previousAmount: totals[previous] ?? 0,
  };
}
