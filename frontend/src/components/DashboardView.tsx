import { Card, CardContent } from "./ui/card";
import { DashboardHoldingsTable } from "./DashboardHoldingsTable";
import { PageHeader } from "./PageHeader";
import { fmtPL, fmtUSD, plClass } from "../format";
import type { Holding, OptionTrade, Totals } from "../types";
import { UnpricedNote } from "./UnpricedNote";

const cardClassName =
  "gap-2 rounded-[20px] border border-[var(--color-card-border)] bg-card/70 py-5 ring-0 backdrop-blur-md";

const EXPIRING_SOON_DAYS = 7;

function summarizeOptions(trades: OptionTrade[]) {
  const open = trades.filter((t) => t.status === "open");
  const priced = open.filter((t) => t.total_pl !== null);
  return {
    openCount: open.length,
    openPl:
      open.length > 0 && priced.length === 0
        ? null
        : priced.reduce((sum, t) => sum + (t.total_pl ?? 0), 0),
    unpricedCount: open.length - priced.length,
    expiringCount: open.filter((t) => t.remaining_dte >= 0 && t.remaining_dte <= EXPIRING_SOON_DAYS)
      .length,
    pastExpiryCount: open.filter((t) => t.remaining_dte < 0).length,
  };
}

function positions(n: number): string {
  return `${n} ${n === 1 ? "position" : "positions"}`;
}

interface DashboardViewProps {
  totals: Totals;
  holdings: Holding[];
  optionTrades: OptionTrade[];
}

export function DashboardView({ totals, holdings, optionTrades }: DashboardViewProps) {
  const options = summarizeOptions(optionTrades);

  return (
    <>
      <PageHeader />

      <div className="dashboard-section">
        <span className="dashboard-section-label">Portfolio</span>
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
              <span className="stat-card-label">Unreal. P/L</span>
              <span className={`stat-card-value ${plClass(totals.unrealized_pl)}`}>
                {fmtPL(totals.unrealized_pl)}
              </span>
            </CardContent>
          </Card>
        </div>
        <UnpricedNote count={totals.unpriced_count} />
      </div>

      <div className="dashboard-section">
        <span className="dashboard-section-label">Options</span>
        <div className="stat-cards">
          <Card className={cardClassName}>
            <CardContent className="flex flex-col gap-2">
              <span className="stat-card-label">Open P/L</span>
              <span className={`stat-card-value ${plClass(options.openPl)}`}>
                {fmtPL(options.openPl)}
              </span>
              {options.unpricedCount > 0 && (
                <span className="refresh-caption">
                  No price for {positions(options.unpricedCount)}
                </span>
              )}
            </CardContent>
          </Card>
          <Card className={cardClassName}>
            <CardContent className="flex flex-col gap-2">
              <span className="stat-card-label">Open Positions</span>
              <span className="stat-card-value">{options.openCount}</span>
            </CardContent>
          </Card>
          <Card className="gap-2 rounded-[20px] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] py-5 ring-0">
            <CardContent className="flex flex-col gap-2">
              <span className="warning-card-label">Expiring Soon</span>
              <span className="warning-card-value">
                {positions(options.expiringCount)} within {EXPIRING_SOON_DAYS} days
              </span>
              {options.pastExpiryCount > 0 && (
                <span className="warning-card-label">
                  {positions(options.pastExpiryCount)} past expiry, update the status
                </span>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="dashboard-section">
        <span className="dashboard-section-label">Top Holdings</span>
        <DashboardHoldingsTable holdings={holdings} />
      </div>
    </>
  );
}
