import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import * as api from "./api";
import type { Holding, HoldingsResponse, OptionTrade, OptionTradesResponse } from "./types";

vi.mock("./api");

const mockedGetHoldings = vi.mocked(api.getHoldings);
const mockedCreateHolding = vi.mocked(api.createHolding);
const mockedUpdateHolding = vi.mocked(api.updateHolding);
const mockedDeleteHolding = vi.mocked(api.deleteHolding);
const mockedGetOptionTrades = vi.mocked(api.getOptionTrades);
const mockedUpdateOptionTrade = vi.mocked(api.updateOptionTrade);
const mockedCreateOptionTrade = vi.mocked(api.createOptionTrade);
const mockedDeleteOptionTrade = vi.mocked(api.deleteOptionTrade);

function holdingRow(
  overrides: Partial<Omit<Holding, "clientKey">> = {},
): Omit<Holding, "clientKey"> {
  return {
    id: 1,
    company_name: "Apple",
    ticker: "AAPL",
    shares_owned: 20,
    avg_price: 200,
    fees: 1.5,
    current_price: 315.32,
    total_cost: 4001.5,
    market_value: 6306.4,
    unrealized_pl: 2304.9,
    unrealized_pct: 0.576,
    day_change: 2,
    day_change_pct: 0.01,
    day_value_change: 20,
    ...overrides,
  };
}

function response(overrides: Partial<Omit<Holding, "clientKey">> = {}): HoldingsResponse {
  const holding = holdingRow(overrides);
  return {
    holdings: [holding],
    totals: {
      market_value: holding.market_value,
      total_cost: holding.total_cost,
      unrealized_pl: holding.unrealized_pl,
      unpriced_count: 0,
      day_change: 20,
      day_change_pct: 0.01,
      day_unknown_count: 0,
    },
  };
}

function tradeRow(
  overrides: Partial<Omit<OptionTrade, "clientKey">> = {},
): Omit<OptionTrade, "clientKey"> {
  return {
    id: 1,
    origin: "Sunil",
    open_date: "2026-06-23",
    ticker: "NVDA",
    strategy: "CSP",
    option_type: "put",
    direction: "short",
    expiration_date: "2026-07-31",
    buying_power: 2832,
    buy_price: 625,
    fees: 0.7,
    rolls_credit: 0,
    last_trade_date: "2026-07-31",
    strike: 195,
    entry_price: 6.25,
    contracts: 1,
    status: "open",
    close_date: "",
    close_price: null,
    share_sale_price: null,
    entry_value: 625,
    remaining_dte: 17,
    current_price: 5.5,
    pl_open: 75,
    pct_pl: 0.12,
    total_pl: 74.3,
    roi: 0.026,
    return_per_month: null,
    underlying_price: 201,
    delta: -0.32,
    theta: -0.08,
    extrinsic_value: 5.5,
    premium_left: null,
    premium_left_per_month: null,
    flags: [],
    rolls: [],
    total_rolls_credit: 0,
    total_fees: 0.7,
    pct_of_premium: 0.119,
    breakeven: 188.76,
    strike_distance: 0.031,
    ...overrides,
  };
}

function tradeResponse(
  overrides: Partial<Omit<OptionTrade, "clientKey">> = {},
): OptionTradesResponse {
  return { option_trades: [tradeRow(overrides)], ibkr_connected: true };
}

async function fillRequiredTradeFields(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Strike"), "195");
  await user.type(screen.getByLabelText("Premium per share"), "6.25");
  await user.type(screen.getByLabelText("Buy Price (first premium, $)"), "6.25");
  await user.type(screen.getByLabelText("Buying Power"), "10000");
  fireEvent.change(screen.getByLabelText("Expiration"), { target: { value: "2099-07-31" } });
}

describe("App", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedGetHoldings.mockResolvedValue(response());
    mockedGetOptionTrades.mockResolvedValue(tradeResponse());
    vi.mocked(api.getCompany).mockResolvedValue({ industry: "", description: "" });
    vi.mocked(api.getStockTransactions).mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("loads and displays holdings on mount", async () => {
    const user = userEvent.setup();
    render(<App />);

    await screen.findByText(/^1 holding,/);
    await user.click(screen.getByRole("button", { name: "Stocks" }));

    expect(await screen.findByText("Apple")).toBeInTheDocument();
    // The row shows cents; the summary figure does not.
    expect(screen.getByText("$6,306.40")).toBeInTheDocument();
    expect(screen.getByText("$6,306")).toBeInTheDocument();
    expect(mockedGetHoldings).toHaveBeenCalledTimes(1);
  });

  it("adds a holding via the Add Holding modal and saves immediately", async () => {
    const user = userEvent.setup();
    mockedCreateHolding.mockResolvedValue(
      holdingRow({ id: 2, company_name: "Microsoft", ticker: "MSFT" }),
    );
    render(<App />);

    await screen.findByText(/^1 holding,/);
    await user.click(screen.getByRole("button", { name: "Stocks" }));
    await screen.findByText("Apple");
    const microsoft = holdingRow({ id: 2, company_name: "Microsoft", ticker: "MSFT" });
    mockedGetHoldings.mockResolvedValue({
      ...response(),
      holdings: [holdingRow(), microsoft],
    });
    await user.click(screen.getByRole("button", { name: /\+ add holding/i }));
    await user.type(screen.getByPlaceholderText("e.g. Apple"), "Microsoft");
    await user.type(screen.getByPlaceholderText("AAPL"), "msft");
    await user.type(screen.getByPlaceholderText("0"), "10");
    const priceInputs = screen.getAllByPlaceholderText("0.00");
    await user.type(priceInputs[0], "150");
    await user.click(screen.getByRole("button", { name: "Add Holding" }));

    await waitFor(() => expect(mockedCreateHolding).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Holding added!")).toBeInTheDocument();
    expect(await screen.findByText("Microsoft")).toBeInTheDocument();
    // The list is read again at once, not at the next 30s poll.
    expect(mockedGetHoldings).toHaveBeenCalledTimes(2);
  });

  it("edits a holding via the Edit modal, pre-filled with its current values", async () => {
    const user = userEvent.setup();
    mockedUpdateHolding.mockResolvedValue(holdingRow({ fees: 9.9 }));
    render(<App />);

    await screen.findByText(/^1 holding,/);
    await user.click(screen.getByRole("button", { name: "Stocks" }));
    await screen.findByText("Apple");
    await user.click(screen.getByRole("button", { name: /edit/i }));

    expect(screen.getByRole("dialog", { name: /edit holding/i })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("e.g. Apple")).toHaveValue("Apple");

    const fees = screen.getAllByPlaceholderText("0.00")[1];
    await user.clear(fees);
    await user.type(fees, "9.9");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(mockedUpdateHolding).toHaveBeenCalledTimes(1));
    expect(mockedUpdateHolding).toHaveBeenCalledWith(1, expect.objectContaining({ fees: 9.9 }));
    expect(await screen.findByText("Holding updated!")).toBeInTheDocument();
  });

  it("deletes a holding from the Edit modal after confirmation", async () => {
    const user = userEvent.setup();
    mockedDeleteHolding.mockResolvedValue(undefined);
    render(<App />);

    await screen.findByText(/^1 holding,/);
    await user.click(screen.getByRole("button", { name: "Stocks" }));
    await screen.findByText("Apple");
    await user.click(screen.getByRole("button", { name: /edit/i }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    mockedGetHoldings.mockResolvedValue({ ...response(), holdings: [] });
    await user.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(mockedDeleteHolding).toHaveBeenCalledWith(1));
    expect(await screen.findByText("Holding deleted!")).toBeInTheDocument();
    expect(screen.queryByText("Apple")).not.toBeInTheDocument();
  });

  it("does not render a Save Changes button", async () => {
    render(<App />);

    await screen.findByText(/^1 holding,/);
    expect(screen.queryByRole("button", { name: /save changes/i })).not.toBeInTheDocument();
  });

  it("skips the poll tick while a modal is open", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ delay: null });
    render(<App />);

    await screen.findByText(/^1 holding,/);
    await user.click(screen.getByRole("button", { name: "Stocks" }));
    await screen.findByText("Apple");
    await user.click(screen.getByRole("button", { name: /\+ add holding/i }));

    mockedGetHoldings.mockClear();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });

    expect(mockedGetHoldings).not.toHaveBeenCalled();
  });

  it("silently refreshes computed columns on a poll tick", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<App />);

    await screen.findByText(/^1 holding,/);

    mockedGetHoldings.mockResolvedValue(response({ market_value: 8000 }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });

    expect(await screen.findByText("$8,000")).toBeInTheDocument();
  });

  it("loads and displays option trades on the Trades tab", async () => {
    const user = userEvent.setup();
    render(<App />);

    await screen.findByText(/^1 holding,/);
    await user.click(screen.getByRole("button", { name: "Options" }));

    expect(await screen.findByText("NVDA 195 P")).toBeInTheDocument();
    expect(mockedGetOptionTrades).toHaveBeenCalledTimes(1);
  });

  it("adds a trade via the Add Trade modal and saves immediately", async () => {
    const user = userEvent.setup();
    mockedCreateOptionTrade.mockResolvedValue(tradeRow({ id: 2, origin: "Adam", ticker: "MSFT" }));
    render(<App />);

    await screen.findByText(/^1 holding,/);
    await user.click(screen.getByRole("button", { name: "Options" }));
    await screen.findByText("NVDA 195 P");
    await user.click(screen.getByRole("button", { name: /new trade/i }));
    await user.selectOptions(screen.getByLabelText("Origin"), "Adam");
    await user.type(screen.getByLabelText("Ticker"), "msft");
    await fillRequiredTradeFields(user);
    await user.click(screen.getByRole("button", { name: "Add Trade" }));

    await waitFor(() => expect(mockedCreateOptionTrade).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Trade added!")).toBeInTheDocument();
    expect(await screen.findByText("MSFT 195 P")).toBeInTheDocument();
  });

  it("deletes a trade from the Edit modal after confirmation", async () => {
    const user = userEvent.setup();
    mockedDeleteOptionTrade.mockResolvedValue(undefined);
    render(<App />);

    await screen.findByText(/^1 holding,/);
    await user.click(screen.getByRole("button", { name: "Options" }));
    await user.click(await screen.findByText("NVDA 195 P"));
    await user.click(screen.getByRole("button", { name: "Edit details" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(mockedDeleteOptionTrade).toHaveBeenCalledWith(1));
    expect(await screen.findByText("Trade deleted!")).toBeInTheDocument();
    expect(screen.queryByText("NVDA 195 P")).not.toBeInTheDocument();
  });

  it("skips the poll tick for both holdings and trades while a trade modal is open", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ delay: null });
    render(<App />);

    await screen.findByText(/^1 holding,/);
    await user.click(screen.getByRole("button", { name: "Options" }));
    await screen.findByText("NVDA 195 P");
    await user.click(screen.getByRole("button", { name: /new trade/i }));

    mockedGetHoldings.mockClear();
    mockedGetOptionTrades.mockClear();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });

    expect(mockedGetHoldings).not.toHaveBeenCalled();
    expect(mockedGetOptionTrades).not.toHaveBeenCalled();
  });
});

describe("App load failures", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("says the load failed instead of showing $0.00 totals", async () => {
    mockedGetHoldings.mockRejectedValue(new Error("500"));
    mockedGetOptionTrades.mockRejectedValue(new Error("500"));

    render(<App />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your data");
    expect(screen.queryByText("$0.00")).not.toBeInTheDocument();
  });

  it("keeps the last figures when a refresh fails", async () => {
    vi.useFakeTimers();
    mockedGetHoldings.mockResolvedValueOnce(response()).mockRejectedValue(new Error("500"));
    mockedGetOptionTrades.mockResolvedValue({ option_trades: [], ibkr_connected: true });

    render(<App />);
    await act(() => vi.advanceTimersByTimeAsync(30_000));

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't refresh");
    expect(screen.getByText("$6,306")).toBeInTheDocument();
  });
});

describe("App smoothness", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockedGetHoldings.mockResolvedValue(response());
    vi.mocked(api.getCompany).mockResolvedValue({ industry: "", description: "" });
    vi.mocked(api.getStockTransactions).mockResolvedValue([]);
    mockedGetOptionTrades.mockResolvedValue({
      option_trades: [tradeRow({ status: "closed", close_price: 1 })],
      ibkr_connected: true,
    });
  });

  const openTab = (user: ReturnType<typeof userEvent.setup>, name: string) =>
    user.click(screen.getByRole("button", { name }));

  it("keeps the trades filter and selected trade across tabs", async () => {
    const user = userEvent.setup();
    render(<App />);
    await openTab(user, "Options");
    await openTab(user, "Closed");
    await user.click(await screen.findByRole("button", { expanded: false }));

    await openTab(user, "Stocks");
    await openTab(user, "Options");

    expect(screen.getByRole("button", { name: "Closed" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { expanded: true })).toBeInTheDocument();
  });

  it("saves a form on Enter", async () => {
    const user = userEvent.setup();
    mockedUpdateHolding.mockResolvedValue(holdingRow({ shares_owned: 30 }));
    render(<App />);
    await openTab(user, "Stocks");
    await user.click(await screen.findByRole("button", { name: "Edit" }));

    const shares = screen.getByDisplayValue("20");
    await user.clear(shares);
    await user.type(shares, "30{Enter}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockedUpdateHolding).toHaveBeenCalledTimes(1);
  });

  it("keeps a form open when the click lands outside it", async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<App />);
    await openTab(user, "Stocks");
    await user.click(await screen.findByRole("button", { name: "Edit" }));

    await user.click(document.body);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("says when a delete fails", async () => {
    const user = userEvent.setup();
    mockedDeleteHolding.mockRejectedValue(new Error("500"));
    render(<App />);
    await openTab(user, "Stocks");
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't delete");
    expect(screen.getByText("Delete Holding")).toBeInTheDocument();
  });
});

describe("App one-click actions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockedGetHoldings.mockResolvedValue(response());
    mockedGetOptionTrades.mockResolvedValue({
      option_trades: [tradeRow({ expiration_date: "2020-01-17", remaining_dte: -3 })],
      ibkr_connected: true,
    });
  });

  async function openPanel(user: ReturnType<typeof userEvent.setup>) {
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Options" }));
    await user.click(await screen.findByText("NVDA 195 P"));
  }

  it("closes a position with the buyback price", async () => {
    const user = userEvent.setup();
    mockedUpdateOptionTrade.mockResolvedValue(tradeRow({ status: "closed", close_price: 1.2 }));
    await openPanel(user);

    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.type(screen.getByLabelText("Buyback price (per share)"), "1.2");
    await user.type(screen.getByLabelText("Closing fees"), "0.65{Enter}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockedUpdateOptionTrade).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        status: "closed",
        close_price: 1.2,
        fees: Math.round((tradeRow().fees + 0.65) * 100) / 100,
      }),
    );
  });

  it("marks a position expired and can undo it", async () => {
    const user = userEvent.setup();
    mockedUpdateOptionTrade
      .mockResolvedValueOnce(tradeRow({ status: "expired", close_date: "2020-01-17" }))
      .mockResolvedValueOnce(tradeRow());
    await openPanel(user);

    await user.click(screen.getByRole("button", { name: "Expired" }));
    await user.click(await screen.findByRole("button", { name: "Undo" }));

    expect(mockedUpdateOptionTrade).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      expect.objectContaining({ status: "expired", close_date: "2020-01-17" }),
    );
    expect(mockedUpdateOptionTrade).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      expect.objectContaining({ status: "open" }),
    );
  });
});

describe("App theme", () => {
  it("switches to light mode and remembers it", async () => {
    const user = userEvent.setup();
    mockedGetHoldings.mockResolvedValue(response());
    mockedGetOptionTrades.mockResolvedValue(tradeResponse());
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Switch to light mode" }));

    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem("folio-theme")).toBe("light");
    expect(screen.getByRole("button", { name: "Switch to dark mode" })).toBeInTheDocument();
    localStorage.clear();
  });
});

describe("Today screen", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockedGetHoldings.mockResolvedValue(response());
    mockedGetOptionTrades.mockResolvedValue(
      tradeResponse({ flags: ["past_strike"], underlying_price: 190, strike_distance: -0.026 }),
    );
  });

  it("names what needs action and offers the next step", async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText("Needs action (1)")).toBeInTheDocument();
    expect(screen.getByText(/2\.6% below strike/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Roll" }));

    expect(screen.getByRole("dialog", { name: "Roll NVDA 195 P" })).toBeInTheDocument();
  });

  it("opens the position on the Options screen", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole("button", { name: /NVDA 195 P ?31 Jul/ }));

    expect(screen.getByRole("complementary", { name: "NVDA 195 P details" })).toBeInTheDocument();
  });
});
