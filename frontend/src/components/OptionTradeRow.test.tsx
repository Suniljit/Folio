import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { OptionTradeRow } from "./OptionTradeRow";
import { makeOptionTrade } from "../test/fixtures";

const rollProps = { onRoll: vi.fn(), onUndoRoll: vi.fn() };

describe("OptionTradeRow", () => {
  it("shows the summary columns and reveals the rest on request", async () => {
    const user = userEvent.setup();
    render(<OptionTradeRow trade={makeOptionTrade()} onEdit={vi.fn()} {...rollProps} />);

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
    render(<OptionTradeRow trade={trade} onEdit={vi.fn()} {...rollProps} />);

    expect(screen.getAllByText("n/a")).toHaveLength(3);
  });

  it("calls onEdit with the row's clientKey when the edit button is clicked", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    render(<OptionTradeRow trade={makeOptionTrade()} onEdit={onEdit} {...rollProps} />);

    await user.click(screen.getByRole("button", { name: /edit/i }));

    expect(onEdit).toHaveBeenCalledWith("1");
  });
});
