import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { PremiumSection } from "./PremiumSection";

vi.mock("../api");

describe("PremiumSection", () => {
  it("shows premium by month and ticker, with undated credit apart", async () => {
    vi.mocked(api.getPremium).mockResolvedValue({
      tickers: ["NVDA"],
      months: [{ month: "2026-12", by_ticker: { NVDA: 624 }, total: 624 }],
      undated: { NVDA: -50 },
      undated_total: -50,
      totals_by_ticker: { NVDA: 574 },
      total: 574,
    });

    render(<PremiumSection />);

    expect(await screen.findByText("Dec 2026")).toBeInTheDocument();
    expect(screen.getByText("Undated")).toBeInTheDocument();
    expect(screen.getAllByText("+$574.00")).toHaveLength(2);

    await userEvent.selectOptions(screen.getByLabelText("Ticker"), "NVDA");

    expect(screen.queryByRole("list", { name: "Premium by ticker" })).not.toBeInTheDocument();
  });
});
