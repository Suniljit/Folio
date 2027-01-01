import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { NewTradeContext } from "./NewTradeContext";

describe("NewTradeContext", () => {
  it("says what is already in the ticker and warns of earnings before expiry", async () => {
    vi.spyOn(api, "getTickerEvents").mockResolvedValue({
      earnings_date: "2027-01-04",
      earnings_estimated: false,
      ex_dividend_date: null,
      available: true,
    });
    vi.spyOn(api, "getExposure").mockResolvedValue({
      tickers: [
        {
          ticker: "NVDA",
          shares_value: 0,
          put_obligation: 12500,
          buying_power: 12500,
          exposure: 12500,
          share_of_total: 0.25,
        },
      ],
      total_exposure: 50000,
      total_put_obligation: 12500,
      total_buying_power: 12500,
      unpriced_tickers: [],
    });
    render(<NewTradeContext ticker="NVDA" expiry="2027-01-15" />);

    const status = await screen.findByRole("status", {}, { timeout: 2000 });

    expect(status).toHaveTextContent("You already have $12,500 in NVDA, 25% of your exposure.");
    expect(status).toHaveTextContent("NVDA reports earnings on 4 Jan, before this expires.");
  });
});
