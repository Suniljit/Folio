import { earningsText, useTickerEvents } from "../events";
import { shortDate } from "../trades";

interface TickerDatesProps {
  ticker: string;
  /** For an open option: dates on or before it are highlighted. */
  expiry?: string;
}

export function TickerDates({ ticker, expiry }: TickerDatesProps) {
  const events = useTickerEvents(ticker);
  const dates = [
    { label: "Earnings", date: events?.earnings_date, text: earningsText(events) },
    {
      label: "Ex-div",
      date: events?.ex_dividend_date,
      text: events?.ex_dividend_date ? shortDate(events.ex_dividend_date) : null,
    },
  ].filter((d) => d.date);
  if (dates.length === 0) return null;

  return (
    <div className="ticker-dates">
      {dates.map(({ label, date, text }) => {
        const beforeExpiry = expiry !== undefined && date! <= expiry;
        return (
          <span
            key={label}
            className={beforeExpiry ? "before-expiry" : undefined}
            title={beforeExpiry ? "Falls on or before expiry" : undefined}
          >
            {label} {text}
          </span>
        );
      })}
    </div>
  );
}
