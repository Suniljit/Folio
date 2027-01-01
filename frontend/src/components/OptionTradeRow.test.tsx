import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { OptionTradeRow } from "./OptionTradeRow";
import { makeOptionTrade } from "../test/fixtures";

const rollProps = { onRoll: vi.fn(), onUndoRoll: vi.fn() };

function Row(props: Omit<ComponentProps<typeof OptionTradeRow>, "expanded" | "onToggle">) {
  const [expanded, setExpanded] = useState(false);
  return <OptionTradeRow {...props} expanded={expanded} onToggle={() => setExpanded((v) => !v)} />;
}

describe("OptionTradeRow", () => {
  it("shows the summary columns and reveals the rest on request", async () => {
    const user = userEvent.setup();
    render(<Row trade={makeOptionTrade()} onEdit={vi.fn()} {...rollProps} />);

    expect(screen.getByText("NVDA 195 P")).toBeInTheDocument();
    expect(screen.getByText("Sunil")).toBeInTheDocument();
    expect(screen.getByText("-1")).toBeInTheDocument(); // sold
    expect(screen.queryByText("$2,832.00")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { expanded: false }));

    expect(screen.getByText("$2,832.00")).toBeInTheDocument();
    expect(screen.getByText("CSP")).toBeInTheDocument();
  });

  it("shows n/a rather than a profit when there is no price", () => {
    const trade = makeOptionTrade({
      current_price: null,
      pl_open: null,
      pct_pl: null,
      total_pl: null,
    });
    render(<Row trade={trade} onEdit={vi.fn()} {...rollProps} />);

    expect(screen.getAllByText("n/a")).toHaveLength(3);
  });

  it("shows flags and the position's Greeks", async () => {
    const user = userEvent.setup();
    const trade = makeOptionTrade({
      flags: ["exercise_risk", "past_strike"],
      extrinsic_value: 0.04,
    });
    render(<Row trade={trade} onEdit={vi.fn()} {...rollProps} />);

    expect(screen.getByText("exercise risk")).toBeInTheDocument();
    expect(screen.getByText("below strike")).toBeInTheDocument();
    expect(screen.getByText("$0.04")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { expanded: false }));

    expect(screen.getByText("-0.32")).toBeInTheDocument();
    expect(screen.getByText("+$8.00")).toBeInTheDocument(); // sold, so decay is a gain
  });

  it("calls onEdit with the row's clientKey when the edit button is clicked", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    render(<Row trade={makeOptionTrade()} onEdit={onEdit} {...rollProps} />);

    await user.click(screen.getByRole("button", { name: /edit/i }));

    expect(onEdit).toHaveBeenCalledWith("1");
  });
});
