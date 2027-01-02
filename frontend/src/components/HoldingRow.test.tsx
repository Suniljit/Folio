import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { HoldingRow } from "./HoldingRow";
import { HoldingsTable } from "./HoldingsTable";
import { makeHolding } from "../test/fixtures";

vi.mock("../api");

beforeEach(() => {
  vi.mocked(api.getCompany).mockResolvedValue({ industry: "", description: "" });
});

describe("HoldingRow", () => {
  it("renders holding fields and computed fields as read-only text", () => {
    render(<HoldingRow share={0.25} holding={makeHolding()} onEdit={vi.fn()} />);

    expect(screen.getByText("Apple")).toBeInTheDocument();
    expect(screen.getByText("AAPL")).toBeInTheDocument();
    expect(screen.getByText("20")).toBeInTheDocument();
    expect(screen.getByText("$315.32")).toBeInTheDocument();
    expect(screen.getByText("$6,306.40")).toBeInTheDocument();
    expect(screen.getByText("+$2,304.90")).toBeInTheDocument();
    expect(screen.getByText("+57.60%")).toBeInTheDocument();
    expect(screen.getByText("25%")).toBeInTheDocument();
  });

  it("shows the industry, and the description on a click", async () => {
    vi.mocked(api.getCompany).mockResolvedValue({
      industry: "Consumer Electronics",
      description: "Apple makes phones.",
    });
    const user = userEvent.setup();
    render(<HoldingRow share={0.25} holding={makeHolding()} onEdit={vi.fn()} />);

    const about = await screen.findByRole("button", { name: /about aapl/i });
    expect(about).toHaveTextContent("Consumer Electronics");
    expect(about).not.toHaveTextContent("Apple makes phones.");
    await user.click(about);
    expect(about).toHaveTextContent("Consumer Electronics · Apple makes phones.");

    expect(about).toHaveAttribute("aria-expanded", "true");
  });

  it("shows a negative unrealized P/L in the negative style", () => {
    render(
      <HoldingRow share={0.25} holding={makeHolding({ unrealized_pl: -100 })} onEdit={vi.fn()} />,
    );

    const plCell = screen.getByText("-$100.00");
    expect(plCell.className).toContain("negative");
  });

  it("calls onEdit with the row's clientKey when the edit button is clicked", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    render(<HoldingRow share={0.25} holding={makeHolding()} onEdit={onEdit} />);

    await user.click(screen.getByRole("button", { name: /edit/i }));

    expect(onEdit).toHaveBeenCalledWith("1");
  });
});

describe("HoldingRow day change", () => {
  it("shows the move per share and on the holding", () => {
    render(<HoldingRow share={0.25} holding={makeHolding()} onEdit={vi.fn()} />);

    expect(screen.getByText("+$2.00")).toHaveTextContent("+1.00%");
    expect(screen.getByText("+$40.00")).toBeInTheDocument();
  });
});

describe("HoldingsTable", () => {
  it("lists the largest holding first, with totals and each share", () => {
    render(
      <HoldingsTable
        holdings={[
          makeHolding({ clientKey: "1", ticker: "SMALL", market_value: 100 }),
          makeHolding({ clientKey: "2", ticker: "BIG", market_value: 300 }),
        ]}
        totals={{
          market_value: 400,
          total_cost: 350,
          unrealized_pl: -50,
          unpriced_count: 0,
          day_change: null,
          day_change_pct: null,
          day_unknown_count: 0,
        }}
        onEdit={vi.fn()}
        onAddOpen={vi.fn()}
      />,
    );

    const tickers = screen.getAllByText(/^(BIG|SMALL)$/).map((el) => el.textContent);
    expect(tickers).toEqual(["BIG", "SMALL"]);
    expect(screen.getByText("75%")).toBeInTheDocument();
    expect(screen.getByText("-$50").className).toContain("negative");
  });
});
