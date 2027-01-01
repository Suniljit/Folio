import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import type { ImportCandidate } from "../types";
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

describe("ImportDialog", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.previewIbkrImport).mockResolvedValue({
      trades: [
        candidate({ key: "new" }),
        candidate({ key: "dup", possible_duplicate: true }),
        candidate({ key: "done", action: "imported" }),
      ],
      warnings: [],
      end_date: "2026-12-31",
    });
    vi.mocked(api.runIbkrImport).mockResolvedValue({ created: 1, updated: 0 });
  });

  it("imports only what is safe unless you tick more", async () => {
    const user = userEvent.setup();
    const onImported = vi.fn();
    render(<ImportDialog onClose={vi.fn()} onImported={onImported} />);

    await user.click(screen.getByRole("button", { name: "Fetch trades" }));
    await user.click(await screen.findByRole("button", { name: "Import 1" }));

    expect(api.runIbkrImport).toHaveBeenCalledWith(["new"], "Sunil");
    expect(onImported).toHaveBeenCalledWith({ created: 1, updated: 0 });
  });
});
