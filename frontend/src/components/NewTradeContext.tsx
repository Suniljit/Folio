import { useEffect, useState } from "react";
import { getExposure, getTickerEvents } from "../api";
import { fmtUSDWhole } from "../format";
import { shortDate } from "../trades";
import type { ExposureResponse, TickerEvents } from "../types";

// Long enough that typing a ticker does not look up each letter on the way.
const TYPING_PAUSE_MS = 600;

interface Found {
  ticker: string;
  events: TickerEvents | null;
  exposure: ExposureResponse | null;
}

/** What to know about a ticker before trading it: earnings and money already in it. */
export function NewTradeContext({ ticker, expiry }: { ticker: string; expiry: string }) {
  const [found, setFound] = useState<Found | null>(null);

  useEffect(() => {
    let current = true;
    // Both are extra: a failed lookup leaves the form as it was.
    const optional = async <T,>(get: () => Promise<T>): Promise<T | null> => {
      try {
        return (await get()) ?? null;
      } catch {
        return null;
      }
    };
    const timer = window.setTimeout(async () => {
      const [events, exposure] = await Promise.all([
        optional(() => getTickerEvents(ticker)),
        optional(getExposure),
      ]);
      if (current) setFound({ ticker, events, exposure });
    }, TYPING_PAUSE_MS);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [ticker]);

  if (found?.ticker !== ticker) return null;
  const { events, exposure } = found;
  const held = exposure?.tickers.find((row) => row.ticker === ticker);
  const earnings = events?.earnings_date;

  return (
    <div className="form-preview" role="status">
      {exposure && (
        <p>
          {!held ? (
            <>You have nothing in {ticker} yet.</>
          ) : held.exposure === null ? (
            <>You already have {ticker}, but it has no share price to total.</>
          ) : (
            <>
              You already have <b>{fmtUSDWhole(held.exposure)}</b> in {ticker}
              {held.share_of_total !== null &&
                `, ${Math.round(held.share_of_total * 100)}% of your exposure`}
              .
            </>
          )}
        </p>
      )}
      {events?.available === false && <p>Earnings date unavailable.</p>}
      {earnings && expiry && earnings <= expiry && (
        <p className="text-[var(--color-warning)]">
          {ticker} reports earnings on {shortDate(earnings)}
          {events.earnings_estimated ? " (est.)" : ""}, before this expires.
        </p>
      )}
    </div>
  );
}
