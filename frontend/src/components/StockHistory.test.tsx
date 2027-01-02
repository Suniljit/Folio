import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import type { StockTransaction } from "../types";
import { StockHistory } from "./StockHistory";

vi.mock("../api");

const ENTRY: StockTransaction = {
  id: 1,
  ticker: "XYZ",
  date: "2026-01-05",
  side: "buy",
  shares: 100,
  price: 10,
  fees: 1,
  note: "Assigned",
  imported: true,
  amount: 1001,
};

describe("StockHistory", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.getStockTransactions).mockResolvedValue([ENTRY]);
    vi.mocked(api.saveStockTransaction).mockResolvedValue(ENTRY);
  });

  it("lists what was bought and sold, and for how much", async () => {
    render(<StockHistory onImported={vi.fn()} />);

    expect(await screen.findByText("$1,001.00")).toBeInTheDocument();
    expect(screen.getByText("Assigned")).toBeInTheDocument();
  });

  it("adds a sale", async () => {
    const user = userEvent.setup();
    render(<StockHistory onImported={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "+ Add a buy or sale" }));
    await user.selectOptions(screen.getByLabelText("Bought or sold"), "sell");
    await user.type(screen.getByLabelText("Ticker"), "abc");
    await user.type(screen.getByLabelText("Shares"), "5");
    await user.type(screen.getByLabelText("Price per share"), "20");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(api.saveStockTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ ticker: "abc", side: "sell", shares: 5, price: 20, fees: 0 }),
      undefined,
    );
  });
});
