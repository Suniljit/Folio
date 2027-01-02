import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import type { HoldingCandidate, ImportCandidate } from "../types";
import { ImportDialog } from "./ImportDialog";

vi.mock("../api");

function candidate(overrides: Partial<ImportCandidate>): ImportCandidate {
  return {
    key: "a",
    action: "new",
    possible_duplicate: false,
    ticker: "XYZ",
    option_type: "put",
    direction: "short",
    strike: 100,
    expiration_date: "2026-02-20",
    open_date: "2026-01-05",
    contracts: 1,
    buy_price: 250,
    status: "open",
    roll_count: 0,
    ...overrides,
  };
}

const RESULT = { created: 1, updated: 0, holdings: 1, history: 1 };

function holding(overrides: Partial<HoldingCandidate>): HoldingCandidate {
  return {
    ticker: "XYZ",
    action: "new",
    shares: 100,
    avg_price: 10,
    current_shares: null,
    current_avg_price: null,
    ...overrides,
  };
}

describe("ImportDialog", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.previewIbkrImport).mockResolvedValue({
      trades: [
        candidate({ key: "new" }),
        candidate({ key: "dup", possible_duplicate: true }),
        candidate({ key: "done", action: "imported" }),
      ],
      holdings: [
        holding({ ticker: "NEW", action: "new" }),
        holding({ ticker: "GONE", action: "remove", shares: null, avg_price: null }),
        holding({ ticker: "SAME", action: "unchanged" }),
      ],
      stock_transactions: [
        {
          ticker: "XYZ",
          date: "2026-01-05",
          side: "buy",
          shares: 100,
          price: 10,
          possible_duplicate: false,
        },
      ],
      warnings: [],
      start_date: "2026-01-01",
      end_date: "2026-12-31",
    });
    vi.mocked(api.runIbkrImport).mockResolvedValue(RESULT);
  });

  it("asks IBKR on opening and imports only what is safe unless you tick more", async () => {
    const user = userEvent.setup();
    const onImported = vi.fn();
    render(<ImportDialog onClose={vi.fn()} onImported={onImported} />);

    // One trade, one new holding and one purchase; the removal is not ticked.
    await user.click(await screen.findByRole("button", { name: "Import 3" }));

    expect(api.previewIbkrImport).toHaveBeenCalledTimes(1);
    expect(api.runIbkrImport).toHaveBeenCalledWith({
      keys: ["new"],
      origin: "Sunil",
      origins: {},
      holdings: ["NEW"],
      history: true,
    });
    expect(onImported).toHaveBeenCalledWith(RESULT);
  });

  it("lets each new trade have its own origin", async () => {
    const user = userEvent.setup();
    render(<ImportDialog onClose={vi.fn()} onImported={vi.fn()} />);

    const [first] = await screen.findAllByRole("combobox", { name: /^Origin of/ });
    await user.selectOptions(first, "Bang");
    await user.click(screen.getByRole("button", { name: "Import 3" }));

    expect(api.runIbkrImport).toHaveBeenCalledWith(
      expect.objectContaining({ origins: { new: "Bang" } }),
    );
  });
});
