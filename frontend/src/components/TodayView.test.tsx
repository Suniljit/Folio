import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TodayView } from "./TodayView";
import { makeOptionTrade } from "../test/fixtures";
import type { ComponentProps } from "react";

function renderToday(props: Partial<ComponentProps<typeof TodayView>> = {}) {
  render(
    <TodayView
      totals={{ market_value: 0, total_cost: 0, unrealized_pl: 0, unpriced_count: 0 }}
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
});
