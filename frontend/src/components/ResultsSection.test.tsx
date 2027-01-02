import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { ResultsSection } from "./ResultsSection";

const group = (label: string, pl: number) => ({
  label,
  trades: 2,
  wins: 1,
  unsold: 0,
  pl,
  return_per_month: 0.0125,
});

describe("ResultsSection", () => {
  it("switches between month, ticker and origin", async () => {
    vi.spyOn(api, "getResults").mockResolvedValue({
      total: group("Total", 300),
      running: [
        { date: "2026-10-02", pl: -100, total: -100 },
        { date: "2026-11-05", pl: 400, total: 300 },
      ],
      average_win: 400,
      average_loss: -100,
      average_days_held: 21.4,
      by_month: [group("2026-11", 300)],
      by_ticker: [group("NVDA", 300)],
      by_origin: [group("Adam", 300)],
      by_delta: [],
    });
    const user = userEvent.setup();
    render(<ResultsSection />);

    expect(await screen.findByText("Nov 2026")).toBeInTheDocument();
    expect(screen.getAllByText("+1.25%")).toHaveLength(2);

    const chart = screen.getByRole("img", { name: /running profit/i });
    expect(chart).toHaveAccessibleName(/\+\$300\.00/);
    expect(screen.getByText("+$400")).toBeInTheDocument();
    expect(screen.getByText("-$100")).toBeInTheDocument();
    expect(screen.getByText("21 days")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "By origin" }));

    expect(screen.getByText("Adam")).toBeInTheDocument();
    expect(screen.queryByText("Nov 2026")).not.toBeInTheDocument();
  });
});
