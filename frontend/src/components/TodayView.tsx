import { CashTiedUp, ComingUp } from "./Upcoming";
import { TickerDates } from "./TickerDates";
import { Button } from "./ui/button";
import { UnpricedNote } from "./UnpricedNote";
import { IbkrWarning } from "./IbkrWarning";
import { flagClass, flagLabel } from "../flags";
import { fmtPct, fmtPL, fmtPLWhole, fmtUSD, fmtUSDWhole, plClass } from "../format";
import { contractName, leftToEarn, positionTheta, shortDate } from "../trades";
import { useCashCollected } from "../useCashCollected";
import type { ActionFlag, Holding, OptionTrade, Totals } from "../types";

export interface TodayActions {
  onOpenTrade: (clientKey: string) => void;
  onClose: (clientKey: string) => void;
  onRoll: (clientKey: string) => void;
  onExpire: (clientKey: string) => void;
}

interface TodayViewProps extends TodayActions {
  totals: Totals;
  holdings: Holding[];
  optionTrades: OptionTrade[];
  ibkrConnected: boolean;
}

// Most pressing first.
const URGENCY: ActionFlag[] = [
  "exercise_risk",
  "past_strike",
  "near_expiry",
  "profit_target",
  "earnings",
  "review_window",
];

// Past expiry outranks every flag.
function urgency(t: OptionTrade): number {
  if (t.remaining_dte < 0) return -1;
  return Math.min(...t.flags.map((flag) => URGENCY.indexOf(flag)));
}

function reason(t: OptionTrade): string {
  const parts: string[] = [];
  if (t.strike_distance !== null) {
    const side = t.strike_distance >= 0 ? "above" : "below";
    parts.push(
      `Stock ${fmtUSD(t.underlying_price)}, ${Math.abs(t.strike_distance * 100).toFixed(1)}% ${side} strike`,
    );
  }
  if (t.remaining_dte >= 0) {
    parts.push(`${t.remaining_dte} ${t.remaining_dte === 1 ? "day" : "days"} left`);
  }
  if (t.total_pl !== null) parts.push(`P/L ${fmtPL(t.total_pl)}`);
  const left = leftToEarn(t);
  if (left !== null && t.flags.some((f) => f === "profit_target" || f === "review_window")) {
    parts.push(`${left} left to earn`);
  }
  return parts.join(" · ");
}

// A sold option that expired on the right side of its strike simply lapsed.
function lapsed(t: OptionTrade): boolean {
  if (t.remaining_dte >= 0 || t.strike_distance === null) return false;
  return t.option_type === "put" ? t.strike_distance > 0 : t.strike_distance < 0;
}

function NextStep({ trade, ...actions }: { trade: OptionTrade } & TodayActions) {
  const key = trade.clientKey;
  const urgent = urgency(trade);
  const [label, act] =
    urgent === -1
      ? lapsed(trade)
        ? ["Mark expired", actions.onExpire]
        : ["Review", actions.onOpenTrade]
      : URGENCY[urgent] === "exercise_risk" || URGENCY[urgent] === "past_strike"
        ? trade.direction === "short"
          ? ["Roll", actions.onRoll]
          : ["Review", actions.onOpenTrade]
        : URGENCY[urgent] === "earnings" || URGENCY[urgent] === "review_window"
          ? ["Review", actions.onOpenTrade]
          : ["Close", actions.onClose];
  return (
    <Button type="button" variant="outline" size="sm" onClick={() => act(key)}>
      {label}
    </Button>
  );
}

export function TodayView({
  totals,
  holdings,
  optionTrades,
  ibkrConnected,
  ...actions
}: TodayViewProps) {
  const open = optionTrades.filter((t) => t.status === "open");
  const priced = open.filter((t) => t.total_pl !== null);
  const openPl =
    open.length > 0 && priced.length === 0
      ? null
      : priced.reduce((sum, t) => sum + (t.total_pl ?? 0), 0);
  const pressing = open
    .filter((t) => t.flags.length > 0 || t.remaining_dte < 0)
    .sort((a, b) => urgency(a) - urgency(b) || a.expiration_date.localeCompare(b.expiration_date));
  const unpriced = open.length - priced.length;

  const cash = useCashCollected();
  const toEarn = open.filter((t) => t.premium_left !== null);
  const stillToEarn =
    toEarn.length === 0 && open.some((t) => t.direction === "short")
      ? null
      : toEarn.reduce((sum, t) => sum + (t.premium_left ?? 0), 0);
  const thetas = open.map(positionTheta).filter((v) => v !== null);
  const theta = thetas.reduce((sum, v) => sum + v, 0);

  const summary = [
    {
      label: cash ? `Cash collected in ${cash.month}` : "Cash collected this month",
      value: fmtPLWhole(cash?.amount ?? null),
      tone: plClass(cash?.amount ?? null),
      note: cash ? `${cash.previousMonth} ${fmtPLWhole(cash.previousAmount)}` : "",
    },
    {
      label: "Open options P/L",
      value: fmtPLWhole(openPl),
      tone: plClass(openPl),
      note: unpriced ? `${unpriced} without a price` : `${open.length} open`,
    },
    {
      label: "Time value still to earn",
      value: fmtUSDWhole(stillToEarn),
      tone: "",
      note: thetas.length ? `theta ${fmtPLWhole(theta)} a day` : "on sold options",
    },
    {
      label: "Stock value",
      value: fmtUSDWhole(totals.market_value),
      tone: "",
      note: `${holdings.length} ${holdings.length === 1 ? "holding" : "holdings"}, today ${fmtPLWhole(totals.day_change)}${totals.day_change_pct === null ? "" : ` (${fmtPct(totals.day_change_pct)})`}, unrealised ${fmtPLWhole(totals.unrealized_pl)}`,
    },
  ];

  return (
    <>
      <dl className="summary-strip">
        {summary.map((item) => (
          <div key={item.label}>
            <dt>{item.label}</dt>
            <dd className={item.tone}>{item.value}</dd>
            <dd className="refresh-caption">{item.note}</dd>
          </div>
        ))}
      </dl>
      <UnpricedNote count={totals.unpriced_count} />
      {!ibkrConnected && open.length > 0 && (
        <IbkrWarning>
          IBKR not connected, so profit targets and exercise risk cannot be checked. Open TWS and
          make sure the API is enabled.
        </IbkrWarning>
      )}

      <section className="dashboard-section">
        <h2 className="dashboard-section-label">Needs action ({pressing.length})</h2>
        <div className="holdings-panel">
          {pressing.length === 0 ? (
            <p className="refresh-caption px-4 py-4">
              {ibkrConnected || open.length === 0
                ? "Nothing needs doing."
                : "Nothing flagged by the checks that could run."}
            </p>
          ) : (
            <ul className="action-list">
              {pressing.map((t) => (
                <li key={t.clientKey}>
                  <button
                    type="button"
                    className="position-toggle"
                    onClick={() => actions.onOpenTrade(t.clientKey)}
                  >
                    <span className="font-semibold text-[var(--color-brand)]">
                      {contractName(t)}
                    </span>
                    <span className="refresh-caption">{shortDate(t.expiration_date)}</span>
                  </button>
                  <span className="trade-flags">
                    {t.remaining_dte < 0 && (
                      <span className="status-badge status-badge-warning">past expiry</span>
                    )}
                    {t.flags
                      .filter((flag) => flag !== "near_expiry" || t.remaining_dte >= 0)
                      .map((flag) => (
                        <span key={flag} className={flagClass(flag)}>
                          {flagLabel(flag, t)}
                        </span>
                      ))}
                  </span>
                  <span className="text-[var(--color-text-dim)]">
                    {reason(t)}
                    <TickerDates ticker={t.ticker} expiry={t.expiration_date} />
                  </span>
                  <NextStep trade={t} {...actions} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <div className="today-columns">
        <CashTiedUp trades={open} />
        <ComingUp holdings={holdings} trades={open} onOpenTrade={actions.onOpenTrade} />
      </div>
    </>
  );
}
