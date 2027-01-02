import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ValidationError } from "../api";
import { OptionTradeModal } from "./OptionTradeModal";
import { makeOptionTrade } from "../test/fixtures";

async function fillRequiredFields(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Ticker"), "nvda");
  await user.type(screen.getByLabelText("Strike"), "195");
  await user.type(screen.getByLabelText("Premium per share"), "6.25");
  await user.type(screen.getByLabelText("Buy Price (first premium, $)"), "6.25");
  await user.type(screen.getByLabelText("Buying Power"), "10000");
  await user.type(screen.getByLabelText("Fees"), "1");
  fireEvent.change(screen.getByLabelText("Open Date"), { target: { value: "2026-06-23" } });
  fireEvent.change(screen.getByLabelText("Expiration"), { target: { value: "2026-07-31" } });
}

describe("OptionTradeModal", () => {
  describe("add mode", () => {
    it("renders nothing when closed", () => {
      render(<OptionTradeModal open={false} mode="add" onClose={vi.fn()} onSubmit={vi.fn()} />);

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("pre-fills a cash-secured put", () => {
      render(<OptionTradeModal open mode="add" onClose={vi.fn()} onSubmit={vi.fn()} />);

      expect(screen.getByRole("dialog", { name: /add trade/i })).toBeInTheDocument();
      expect(screen.getByLabelText("Ticker")).toHaveValue("");
      expect(screen.getByLabelText("Origin")).toHaveValue("Sunil");
      expect(screen.getByLabelText("Strategy")).toHaveValue("CSP");
      expect(screen.getByRole("button", { name: "Sell put" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(screen.getByLabelText("Status")).toHaveValue("open");
      expect(screen.queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
    });

    it("shows per-field validation errors and does not submit when required fields are blank", async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn();
      render(<OptionTradeModal open mode="add" onClose={vi.fn()} onSubmit={onSubmit} />);

      await user.click(screen.getByRole("button", { name: "Add Trade" }));

      expect(screen.getByText("Ticker must be 1-5 uppercase letters.")).toBeInTheDocument();
      expect(screen.getByText("Strike must be greater than 0.")).toBeInTheDocument();
      expect(screen.getByText("Expiration date is required.")).toBeInTheDocument();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("takes a blank buy price from the entry price", async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      render(<OptionTradeModal open mode="add" onClose={vi.fn()} onSubmit={onSubmit} />);

      await fillRequiredFields(user);
      await user.clear(screen.getByLabelText("Buy Price (first premium, $)"));
      await user.click(screen.getByRole("button", { name: "Add Trade" }));

      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ buy_price: 625 }));
    });

    it("previews the trade and fills buying power from the strike", async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      render(<OptionTradeModal open mode="add" onClose={vi.fn()} onSubmit={onSubmit} />);

      await user.type(screen.getByLabelText("Ticker"), "nvda");
      await user.type(screen.getByLabelText("Strike"), "160");
      await user.type(screen.getByLabelText("Premium per share"), "3.40");
      fireEvent.change(screen.getByLabelText("Expiration"), { target: { value: "2099-07-31" } });

      expect(screen.getByText("$340.00")).toBeInTheDocument();
      expect(screen.getByText("$16,000.00")).toBeInTheDocument();
      expect(screen.getByText("$156.60")).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Add Trade" }));

      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ buying_power: 16000, buy_price: 340 }),
      );
    });

    it("sets direction and strategy from the trade type", async () => {
      const user = userEvent.setup();
      render(<OptionTradeModal open mode="add" onClose={vi.fn()} onSubmit={vi.fn()} />);

      await user.click(screen.getByRole("button", { name: "Buy call" }));

      expect(screen.getByLabelText("Strategy")).toHaveValue("Long Call");
    });

    it("requires a close price once a trade is marked closed", async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn();
      render(<OptionTradeModal open mode="add" onClose={vi.fn()} onSubmit={onSubmit} />);

      await fillRequiredFields(user);
      await user.selectOptions(screen.getByLabelText("Status"), "closed");
      await user.click(screen.getByRole("button", { name: "Add Trade" }));

      expect(screen.getByText("Close price is required.")).toBeInTheDocument();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("rejects an expiration date before the open date", async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn();
      render(<OptionTradeModal open mode="add" onClose={vi.fn()} onSubmit={onSubmit} />);

      await fillRequiredFields(user);
      fireEvent.change(screen.getByLabelText("Open Date"), { target: { value: "2026-07-31" } });
      fireEvent.change(screen.getByLabelText("Expiration"), { target: { value: "2026-06-23" } });

      await user.click(screen.getByRole("button", { name: "Add Trade" }));

      expect(screen.getByText("Expiration date must not be before open date.")).toBeInTheDocument();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("rejects fractional contracts", async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn();
      render(<OptionTradeModal open mode="add" onClose={vi.fn()} onSubmit={onSubmit} />);

      await fillRequiredFields(user);
      const contracts = screen.getByPlaceholderText("0");
      await user.clear(contracts);
      await user.type(contracts, "1.5");

      await user.click(screen.getByRole("button", { name: "Add Trade" }));

      expect(screen.getByText("Contracts must be a whole number.")).toBeInTheDocument();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("submits a fully-populated row and clears the form", async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      render(<OptionTradeModal open mode="add" onClose={vi.fn()} onSubmit={onSubmit} />);

      await fillRequiredFields(user);

      await user.click(screen.getByRole("button", { name: "Add Trade" }));

      expect(onSubmit).toHaveBeenCalledWith({
        origin: "Sunil",
        ticker: "NVDA",
        strategy: "CSP",
        option_type: "put",
        direction: "short",
        open_date: "2026-06-23",
        expiration_date: "2026-07-31",
        last_trade_date: "",
        strike: 195,
        entry_price: 6.25,
        buy_price: 6.25,
        buying_power: 10000,
        fees: 1,
        rolls_credit: 0,
        contracts: 1,
        status: "open",
        close_date: "",
        close_price: null,
        share_sale_price: null,
        notes: "",
        entry_delta: null,
      });
    });

    it("shows server-side field errors returned from a failed submit", async () => {
      const user = userEvent.setup();
      const onSubmit = vi
        .fn()
        .mockRejectedValue(new ValidationError({ strike: "Strike must be greater than 0" }));
      render(<OptionTradeModal open mode="add" onClose={vi.fn()} onSubmit={onSubmit} />);

      await fillRequiredFields(user);
      await user.click(screen.getByRole("button", { name: "Add Trade" }));

      expect(await screen.findByText("Strike must be greater than 0")).toBeInTheDocument();
    });

    it("closes without submitting when Cancel is clicked", async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      const onSubmit = vi.fn();
      render(<OptionTradeModal open mode="add" onClose={onClose} onSubmit={onSubmit} />);

      await user.click(screen.getByRole("button", { name: /cancel/i }));

      expect(onClose).toHaveBeenCalled();
      expect(onSubmit).not.toHaveBeenCalled();
    });
  });

  describe("edit mode", () => {
    const initialValues = {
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
      contracts: 100,
      status: "open" as const,
      close_date: "",
      close_price: null,
      share_sale_price: null,
      notes: "",
      entry_delta: null,
    };

    it("pre-fills the form with initial values", () => {
      render(
        <OptionTradeModal
          open
          mode="edit"
          initialValues={initialValues}
          onClose={vi.fn()}
          onSubmit={vi.fn()}
          onDelete={vi.fn()}
        />,
      );

      expect(screen.getByRole("dialog", { name: /edit trade/i })).toBeInTheDocument();
      expect(screen.getByLabelText("Origin")).toHaveValue("Sunil");
      expect(screen.getByLabelText("Ticker")).toHaveValue("NVDA");
    });

    it("submits updated fields", async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      render(
        <OptionTradeModal
          open
          mode="edit"
          initialValues={initialValues}
          onClose={vi.fn()}
          onSubmit={onSubmit}
          onDelete={vi.fn()}
        />,
      );

      const contracts = screen.getByPlaceholderText("0");
      await user.clear(contracts);
      await user.type(contracts, "200");
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(onSubmit).toHaveBeenCalledWith({ ...initialValues, contracts: 200 });
    });

    it("keeps a roll credit typed before rolls were recorded", async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      render(
        <OptionTradeModal
          open
          mode="edit"
          initialValues={{ ...initialValues, rolls_credit: -40 }}
          onClose={vi.fn()}
          onSubmit={onSubmit}
        />,
      );
      expect(screen.queryByLabelText(/roll credit/i)).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(onSubmit).toHaveBeenCalledWith({ ...initialValues, rolls_credit: -40 });
    });

    it("shows a delete confirmation step before calling onDelete", async () => {
      const user = userEvent.setup();
      const onDelete = vi.fn();
      render(
        <OptionTradeModal
          open
          mode="edit"
          initialValues={initialValues}
          onClose={vi.fn()}
          onSubmit={vi.fn()}
          onDelete={onDelete}
        />,
      );

      await user.click(screen.getByRole("button", { name: "Delete" }));
      expect(onDelete).not.toHaveBeenCalled();
      expect(screen.getByText(/can't be undone/i)).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Delete" }));
      expect(onDelete).toHaveBeenCalledTimes(1);
    });
  });
});

describe("OptionTradeModal notes and delta", () => {
  it("keeps both when a trade is edited", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <OptionTradeModal
        open
        mode="edit"
        initialValues={makeOptionTrade({ notes: "Happy to own it", entry_delta: 0.25 })}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ notes: "Happy to own it", entry_delta: 0.25 }),
    );
  });
});
