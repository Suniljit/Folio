import { Card, CardContent } from "./ui/card";
import { fmtPL, fmtUSD, plClass } from "../format";
import { UnpricedNote } from "./UnpricedNote";
import type { Totals } from "../types";

const cardClassName = "gap-2 rounded-[12px] border border-[var(--color-line)] bg-card py-4 ring-0";

export function StatCards({ totals }: { totals: Totals }) {
  return (
    <>
      <div className="stat-cards">
        <Card className={cardClassName}>
          <CardContent className="flex flex-col gap-2">
            <span className="stat-card-label">Market Value</span>
            <span className="stat-card-value">{fmtUSD(totals.market_value)}</span>
          </CardContent>
        </Card>
        <Card className={cardClassName}>
          <CardContent className="flex flex-col gap-2">
            <span className="stat-card-label">Total Cost</span>
            <span className="stat-card-value">{fmtUSD(totals.total_cost)}</span>
          </CardContent>
        </Card>
        <Card className={cardClassName}>
          <CardContent className="flex flex-col gap-2">
            <span className="stat-card-label">Unrealized P/L</span>
            <span className={`stat-card-value ${plClass(totals.unrealized_pl)}`}>
              {fmtPL(totals.unrealized_pl)}
            </span>
          </CardContent>
        </Card>
      </div>
      <UnpricedNote count={totals.unpriced_count} />
    </>
  );
}
