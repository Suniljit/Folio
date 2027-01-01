import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { makeOptionTrade } from "../test/fixtures";
import { AssignDialog } from "./AssignDialog";

describe("AssignDialog", () => {
  it("passes on the share sale price and adds its fees", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <AssignDialog trade={makeOptionTrade({ fees: 1 })} onClose={vi.fn()} onSubmit={onSubmit} />,
    );

    await user.type(screen.getByLabelText("Shares sold at (per share)"), "92.5");
    await user.type(screen.getByLabelText("Share sale fees"), "0.5");
    await user.click(screen.getByRole("button", { name: "Mark assigned" }));

    expect(onSubmit).toHaveBeenCalledWith({ share_sale_price: 92.5, fees: 1.5 });
  });

  it("allows the price to be left for later", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <AssignDialog trade={makeOptionTrade({ fees: 1 })} onClose={vi.fn()} onSubmit={onSubmit} />,
    );

    await user.click(screen.getByRole("button", { name: "Mark assigned" }));

    expect(onSubmit).toHaveBeenCalledWith({ share_sale_price: null, fees: 1 });
  });
});
