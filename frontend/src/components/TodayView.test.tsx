import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { TodayView } from "./TodayView";
import { makeOptionTrade } from "../test/fixtures";
import { localDate } from "../lib/utils";
import type { ComponentProps } from "react";

function dayFromNow(days: number): string {
  const day = new Date();
  day.setDate(day.getDate() + days);
  return localDate(day);
}

function renderToday(props: Partial<ComponentProps<typeof TodayView>> = {}) {
  render(
    <TodayView
      totals={{
        market_value: 0,
        total_cost: 0,
        unrealized_pl: 0,
        unpriced_count: 0,
        day_change: 0,
        day_change_pct: null,
        day_unknown_count: 0,
      }}
      holdings={[]}
      optionTrades={[makeOptionTrade()]}
      ibkrConnected
      onOpenTrade={vi.fn()}
      onClose={vi.fn()}
      onRoll={vi.fn()}
      onExpire={vi.fn()}
      {...props}
    />,
  );
}

vi.mock("../api");

beforeEach(() => {
  vi.mocked(api.getPremium).mockResolvedValue({
    tickers: [],
    months: [],
    undated: {},
    undated_total: 0,
    totals_by_ticker: {},
    total: 0,
  });
});

describe("TodayView", () => {
  it("does not claim nothing needs doing while IBKR is not connected", () => {
    renderToday({ ibkrConnected: false });

    expect(screen.getByRole("status")).toHaveTextContent("IBKR not connected");
    expect(screen.getByText("Nothing flagged by the checks that could run.")).toBeInTheDocument();
    expect(screen.queryByText("Nothing needs doing.")).not.toBeInTheDocument();
  });

  it("says a rolled trade's profit tag is about the latest leg", () => {
    renderToday({
      optionTrades: [makeOptionTrade({ flags: ["profit_target"], pct_pl: 0.6, rolls_credit: 120 })],
    });

    expect(screen.getByText("leg 60% earned")).toHaveClass("status-badge-good");
  });

  it("shows cash tied up by expiry week and what is coming up", () => {
    renderToday({
      optionTrades: [makeOptionTrade({ expiration_date: dayFromNow(9), remaining_dte: 9 })],
    });

    const tied = screen.getByRole("list", { name: "Cash tied up by expiry week" });
    expect(tied).toHaveTextContent("$2,832");
    expect(screen.getByRole("button", { name: "NVDA 195 P expires" })).toBeInTheDocument();
  });

  it("does not show time value as $0 when no option has a price", () => {
    renderToday({ optionTrades: [makeOptionTrade({ premium_left: null, theta: null })] });

    expect(screen.getByText("Time value still to earn").nextSibling).toHaveTextContent("n/a");
  });
});
