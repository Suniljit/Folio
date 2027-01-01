import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { RollModal } from "./RollModal";
import { makeOptionTrade } from "../test/fixtures";

async function fillNewOption(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Option Sell Price (per share)"), "57.5");
  await user.type(screen.getByLabelText("New Expiration"), "2099-01-15");
}

describe("RollModal", () => {
  it("records a buyback and a new sale when not assigned", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<RollModal trade={makeOptionTrade()} onClose={vi.fn()} onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText("Option Buyback Price (per share)"), "56.5");
    await fillNewOption(user);
    await user.click(screen.getByRole("button", { name: "Record Roll" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        assigned: false,
        buyback_price: 56.5,
        share_sale_price: null,
        new_premium: 57.5,
        new_strike: 195,
      }),
    );
  });

  it("asks for the stock sell price instead when assigned", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<RollModal trade={makeOptionTrade()} onClose={vi.fn()} onSubmit={onSubmit} />);

    await user.click(screen.getByRole("button", { name: "Assigned" }));
    expect(screen.queryByLabelText("Option Buyback Price (per share)")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Stock Sell Price (per share)"), "122.28");
    await fillNewOption(user);
    await user.click(screen.getByRole("button", { name: "Record Roll" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ assigned: true, share_sale_price: 122.28, buyback_price: null }),
    );
  });

  it("moves buying power with the strike unless it has been typed", async () => {
    const user = userEvent.setup();
    render(<RollModal trade={makeOptionTrade()} onClose={vi.fn()} onSubmit={vi.fn()} />);
    const strike = screen.getByLabelText("New Strike");
    const buyingPower = screen.getByLabelText("Buying Power");

    await user.clear(strike);
    await user.type(strike, "130");
    expect(buyingPower).toHaveValue(1888); // 2832 x 130 / 195

    await user.clear(buyingPower);
    await user.type(buyingPower, "2000");
    await user.type(strike, "0");
    expect(buyingPower).toHaveValue(2000);
  });

  it("does not submit an incomplete roll", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<RollModal trade={makeOptionTrade()} onClose={vi.fn()} onSubmit={onSubmit} />);

    await user.click(screen.getByRole("button", { name: "Record Roll" }));

    expect(screen.getByText("Buyback price is required.")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
