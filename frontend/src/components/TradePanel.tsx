import { RollHistory } from "./RollHistory";
import { Button } from "./ui/button";
import { earningsText, useTickerEvents } from "../events";
import { fmtPct, fmtPL, fmtUSD, plClass } from "../format";
import { contractName, leftToEarn, positionTheta, shortDate } from "../trades";
import type { OptionTrade } from "../types";

export interface TradeActions {
  onEdit: (clientKey: string) => void;
  onClose: (clientKey: string) => void;
  onRoll: (clientKey: string) => void;
  onExpire: (clientKey: string) => void;
  onAssign: (clientKey: string) => void;
  onUndoRoll: (clientKey: string) => void;
}

interface TradePanelProps extends TradeActions {
  trade: OptionTrade;
  /** Hides the panel. Not to be confused with closing the position. */
  onDismiss: () => void;
}

function Rows({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <section className="panel-section">
      <h3>{title}</h3>
      <dl>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function TradePanel({
  trade,
  onDismiss,
  onEdit,
  onClose,
  onRoll,
  onExpire,
  onAssign,
  onUndoRoll,
}: TradePanelProps) {
  const isOpen = trade.status === "open";
  const isShort = trade.direction === "short";
  const key = trade.clientKey;
  const events = useTickerEvents(trade.ticker);
  // A failed lookup must not read as "no date coming".
  const noDate = events?.available ? "none announced" : "n/a";
  const exDividend = events?.ex_dividend_date;
  const name = contractName(trade);
  const opened = trade.rolls[0]?.old_premium ?? trade.entry_price;
  const premium = trade.buy_price + (isShort ? trade.total_rolls_credit : 0);

  return (
    <aside className="trade-panel" aria-label={`${name} details`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{name}</h2>
          <p className="refresh-caption">
            {trade.strategy} · {isShort ? "sold" : "bought"} {trade.contracts} · expires{" "}
            {shortDate(trade.expiration_date, true)} · idea: {trade.origin}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Hide details"
          onClick={onDismiss}
        >
          ✕
        </Button>
      </div>

      <div>
        <div className={`text-[30px] font-semibold tabular-nums ${plClass(trade.total_pl)}`}>
          {fmtPL(trade.total_pl)}
        </div>
        <p className="refresh-caption">
          {trade.pct_of_premium === null
            ? "No price to work from"
            : `${Math.round(trade.pct_of_premium * 100)}% of the ${fmtUSD(premium)} premium, after ${fmtUSD(trade.total_fees)} fees`}
        </p>
      </div>

      {isOpen ? (
        <div className="flex flex-wrap gap-1.5">
          <Button type="button" variant="brand" onClick={() => onClose(key)}>
            Close
          </Button>
          {isShort && (
            <Button type="button" variant="outline" onClick={() => onRoll(key)}>
              Roll
            </Button>
          )}
          {trade.remaining_dte <= 0 && (
            <Button type="button" variant="outline" onClick={() => onExpire(key)}>
              Expired
            </Button>
          )}
          {isShort && (
            <Button type="button" variant="outline" onClick={() => onAssign(key)}>
              Assigned
            </Button>
          )}
        </div>
      ) : (
        <p>
          <span className="status-badge">{trade.status}</span>
          {trade.close_date && ` on ${shortDate(trade.close_date, true)}`}
        </p>
      )}

      {isOpen && isShort && (
        <Rows title="Worth holding?" rows={[["Still to earn", leftToEarn(trade) ?? "n/a"]]} />
      )}
      <Rows
        title="Risk"
        rows={[
          ["Stock price", fmtUSD(trade.underlying_price)],
          ["Delta", trade.delta === null ? "n/a" : Math.abs(trade.delta).toFixed(2)],
          [
            "Delta at entry",
            trade.entry_delta === null ? "not recorded" : trade.entry_delta.toFixed(2),
          ],
          ["Theta per day (position)", fmtPL(positionTheta(trade))],
          ["Time value left (per share)", fmtUSD(trade.extrinsic_value)],
          ["Breakeven", fmtUSD(trade.breakeven)],
          ...(isOpen
            ? ([
                ["Next earnings", earningsText(events, true) ?? noDate],
                ["Next ex-dividend", exDividend ? shortDate(exDividend, true) : noDate],
              ] as [string, string][])
            : []),
          ["Buying power", fmtUSD(trade.buying_power)],
          ["Return on buying power", fmtPct(trade.roi)],
          ...(isOpen
            ? []
            : [["Return per month", fmtPct(trade.return_per_month)] as [string, string]]),
        ]}
      />
      {trade.notes && (
        <section className="panel-section">
          <h3>Why this trade</h3>
          <p className="text-sm break-words whitespace-pre-wrap">{trade.notes}</p>
        </section>
      )}
      <Rows
        title="History"
        rows={[
          [
            `${shortDate(trade.open_date, true)} · ${isShort ? "sold" : "bought"} at ${fmtUSD(opened)}`,
            fmtUSD(trade.buy_price),
          ],
          ["Roll credit", fmtUSD(trade.total_rolls_credit)],
          ...(trade.status === "assigned" && isShort && trade.option_type === "put"
            ? [
                [
                  "Shares sold at",
                  trade.share_sale_price === null ? "not entered" : fmtUSD(trade.share_sale_price),
                ] as [string, string],
              ]
            : []),
          ["Fees", fmtUSD(trade.total_fees)],
        ]}
      />
      {trade.rolls.length > 0 && <RollHistory trade={trade} onUndo={() => onUndoRoll(key)} />}
      {/* Without a roll these only repeat the headline and History. */}
      {trade.rolls.length > 0 && (
        <Rows
          title="Latest leg"
          rows={[
            ["Sold at", fmtUSD(trade.entry_price)],
            ["P/L", fmtPL(trade.pl_open)],
            ["Entry value", fmtUSD(trade.entry_value)],
          ]}
        />
      )}

      <Button type="button" variant="outline" className="self-start" onClick={() => onEdit(key)}>
        Edit details
      </Button>
    </aside>
  );
}
