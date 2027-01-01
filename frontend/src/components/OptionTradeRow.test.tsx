import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { OptionTradeRow } from "./OptionTradeRow";
import { makeOptionTrade } from "../test/fixtures";

function renderRow(props: Partial<ComponentProps<typeof OptionTradeRow>> = {}) {
  render(
    <table>
      <tbody>
        <OptionTradeRow
          trade={makeOptionTrade()}
          finished={false}
          selected={false}
          onSelect={vi.fn()}
          {...props}
        />
      </tbody>
    </table>,
  );
}

describe("OptionTradeRow", () => {
  it("shows the position and selects it on click", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderRow({ onSelect });

    expect(screen.getByText("NVDA 195 P")).toBeInTheDocument();
    expect(screen.getByText("+3%")).toBeInTheDocument(); // above the strike
    expect(screen.getByText("0.32")).toBeInTheDocument();
    expect(screen.getByText("12%")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { expanded: false }));

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("1");
  });

  it("shows n/a rather than a profit when there is no price", () => {
    renderRow({
      trade: makeOptionTrade({ current_price: null, total_pl: null, pct_of_premium: null }),
    });

    expect(screen.getAllByText("n/a")).toHaveLength(3);
  });

  it("shows how a finished trade ended", () => {
    renderRow({
      finished: true,
      trade: makeOptionTrade({ status: "expired", close_date: "2026-07-31", current_price: 0 }),
    });

    expect(screen.getByText("expired")).toBeInTheDocument();
    expect(screen.getByText("$0.00")).toBeInTheDocument();
  });

  it("shows flags", () => {
    renderRow({ trade: makeOptionTrade({ flags: ["exercise_risk", "past_strike"] }) });

    expect(screen.getByText("exercise risk")).toBeInTheDocument();
    expect(screen.getByText("below strike")).toBeInTheDocument();
  });
});
