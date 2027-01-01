import { describe, expect, it } from "vitest";
import { withEarningsFlag } from "./flags";
import { makeOptionTrade } from "./test/fixtures";

const events = (earnings_date: string) => ({
  NVDA: { earnings_date, earnings_estimated: false, ex_dividend_date: null, available: true },
});

describe("withEarningsFlag", () => {
  it("flags an open option only when earnings fall on or before expiry", () => {
    const trade = makeOptionTrade({ expiration_date: "2026-07-31" });

    expect(withEarningsFlag(trade, events("2026-07-31")).flags).toEqual(["earnings"]);
    expect(withEarningsFlag(trade, events("2026-08-01")).flags).toEqual([]);
    expect(withEarningsFlag({ ...trade, status: "closed" }, events("2026-07-20")).flags).toEqual(
      [],
    );
  });
});
