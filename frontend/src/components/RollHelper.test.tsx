import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RollModal } from "./RollModal";
import { makeOptionTrade } from "../test/fixtures";

function answer(status: number, body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: status < 300, status, json: () => Promise.resolve(body) }),
  );
}

describe("Roll helper", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("fills the roll form from the strike picked", async () => {
    const user = userEvent.setup();
    answer(200, {
      buyback_price: 5.5,
      buyback_live: true,
      candidates: [
        {
          expiration_date: "2099-01-15",
          strike: 190,
          premium: 6.1,
          live: true,
          delta: -0.28,
          net_credit: 60,
          breakeven: 183.15,
          days_later: 14,
        },
      ],
    });
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<RollModal trade={makeOptionTrade()} onClose={vi.fn()} onSubmit={onSubmit} />);

    await user.click(screen.getByRole("button", { name: "Find strikes" }));
    await user.click(await screen.findByRole("button", { name: /Use 190 expiring/ }));
    await user.click(screen.getByRole("button", { name: "Record Roll" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        buyback_price: 5.5,
        new_strike: 190,
        new_expiration: "2099-01-15",
        new_premium: 6.1,
      }),
    );
  });

  it("says why when TWS cannot help", async () => {
    const user = userEvent.setup();
    answer(503, { detail: "TWS is not connected. Open it, then try again." });
    render(<RollModal trade={makeOptionTrade()} onClose={vi.fn()} onSubmit={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Find strikes" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("TWS is not connected");
  });
});
