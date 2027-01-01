import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TickerDates } from "./TickerDates";
import { EventsContext } from "../events";

const events = {
  NVDA: {
    earnings_date: "2026-07-28",
    earnings_estimated: true,
    ex_dividend_date: "2026-08-05",
    available: true,
  },
};

function renderDates(ticker: string, expiry?: string) {
  render(
    <EventsContext.Provider value={events}>
      <TickerDates ticker={ticker} expiry={expiry} />
    </EventsContext.Provider>,
  );
}

describe("TickerDates", () => {
  it("highlights only the dates on or before expiry", () => {
    renderDates("NVDA", "2026-07-31");

    expect(screen.getByText(/Earnings 28 Jul \(est\.\)/)).toHaveClass("before-expiry");
    expect(screen.getByText(/Ex-div 5 Aug/)).not.toHaveClass("before-expiry");
  });

  it("shows nothing for a ticker with no dates", () => {
    renderDates("AAPL");

    expect(screen.queryByText(/Earnings|Ex-div/)).not.toBeInTheDocument();
  });
});
