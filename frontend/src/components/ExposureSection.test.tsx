import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { ExposureSection } from "./ExposureSection";

vi.mock("../api");

describe("ExposureSection", () => {
  it("shows each ticker with its share of the total and flags missing prices", async () => {
    vi.mocked(api.getExposure).mockResolvedValue({
      tickers: [
        {
          ticker: "NVDA",
          shares_value: 1000,
          put_obligation: 19500,
          buying_power: 5000,
          exposure: 20500,
          share_of_total: 1,
        },
        {
          ticker: "ZZZ",
          shares_value: null,
          put_obligation: 0,
          buying_power: 0,
          exposure: null,
          share_of_total: null,
        },
      ],
      total_exposure: 20500,
      total_put_obligation: 19500,
      total_buying_power: 5000,
      unpriced_tickers: ["ZZZ"],
    });

    vi.mocked(api.getIndustries).mockResolvedValue({
      industries: [
        {
          industry: "Semiconductors",
          tickers: ["AMD", "NVDA"],
          exposure: 20500,
          share_of_total: 1,
        },
        { industry: "", tickers: ["ZZZ"], exposure: null, share_of_total: null },
      ],
    });

    render(<ExposureSection />);

    expect(await screen.findByText("NVDA")).toBeInTheDocument();
    expect(await screen.findByText("Semiconductors")).toBeInTheDocument();
    expect(screen.getByText("AMD, NVDA")).toBeInTheDocument();
    expect(screen.getByText("No industry listed")).toBeInTheDocument();
    expect(screen.getAllByText("100.0%")).toHaveLength(2);
    expect(screen.getByText(/No share price for ZZZ/)).toBeInTheDocument();
  });
});
