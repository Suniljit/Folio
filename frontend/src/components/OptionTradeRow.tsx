import { TableCell, TableRow } from "./ui/table";
import { Button } from "./ui/button";
import { flagLabel } from "../flags";
import { RollHistory } from "./RollHistory";
import { fmtPct, fmtPL, fmtUSD, plClass } from "../format";
import type { OptionTrade } from "../types";

export const OPTION_COLUMN_COUNT = 10;

interface OptionTradeRowProps {
  trade: OptionTrade;
  expanded: boolean;
  onToggle: (clientKey: string) => void;
  onEdit: (clientKey: string) => void;
  onRoll: (clientKey: string) => void;
  onUndoRoll: (clientKey: string) => void;
}

function shortDate(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function OptionTradeRow({
  trade,
  expanded,
  onToggle,
  onEdit,
  onRoll,
  onUndoRoll,
}: OptionTradeRowProps) {
  const isOpen = trade.status === "open";
  const contract = `${trade.ticker} ${trade.strike} ${trade.option_type === "call" ? "C" : "P"}`;
  const quantity = trade.direction === "short" ? -trade.contracts : trade.contracts;

  // IBKR quotes theta per share; show what the whole position gains or loses per day.
  const positionTheta = trade.theta === null ? null : trade.theta * 100 * quantity;

  const details: [string, string][] = [
    ["Strategy", trade.strategy],
    ["Direction", trade.direction === "short" ? "Short (sold)" : "Long (bought)"],
    ["Status", trade.status],
    ["Stock price", fmtUSD(trade.underlying_price)],
    ["Delta", trade.delta === null ? "n/a" : trade.delta.toFixed(2)],
    ["Theta per day (position)", fmtPL(positionTheta)],
    ["Extrinsic value (per share)", fmtUSD(trade.extrinsic_value)],
    ["Open date", trade.open_date],
    ["Expiration", trade.expiration_date],
    ["Entry value", fmtUSD(trade.entry_value)],
    ["Buy price (first premium)", fmtUSD(trade.buy_price)],
    ["Fees", fmtUSD(trade.total_fees)],
    ["Roll credit", fmtUSD(trade.total_rolls_credit)],
    ["Latest leg P/L", fmtPL(trade.pl_open)],
    ["ROI", fmtPct(trade.roi)],
    ["Buying power", fmtUSD(trade.buying_power)],
    ["Last trade date", trade.last_trade_date || "none"],
    ["Close date", trade.close_date || "none"],
  ];

  return (
    <>
      <TableRow className="border-b-[var(--row-separator)] hover:bg-transparent">
        <TableCell className="py-2 pr-1 pl-5">
          <button
            type="button"
            className="position-toggle"
            aria-expanded={expanded}
            onClick={() => onToggle(trade.clientKey)}
          >
            <span aria-hidden="true">{expanded ? "▾" : "▸"}</span>
            <span className="font-semibold text-[var(--color-brand)]">{contract}</span>
            <span className="text-[var(--color-text-dim)]">{shortDate(trade.expiration_date)}</span>
          </button>
          {trade.flags.length > 0 && (
            <div className="trade-flags">
              {trade.flags.map((flag) => (
                <span key={flag} className="status-badge status-badge-warning">
                  {flagLabel(flag, trade)}
                </span>
              ))}
            </div>
          )}
        </TableCell>
        <TableCell className="px-1 py-2">{trade.origin}</TableCell>
        <TableCell className="cell-computed px-1 py-2">
          {!isOpen ? (
            <span className="status-badge">{trade.status}</span>
          ) : trade.remaining_dte < 0 ? (
            <span className="status-badge status-badge-warning">past expiry</span>
          ) : (
            trade.remaining_dte
          )}
        </TableCell>
        <TableCell className="px-1 py-2">{quantity}</TableCell>
        <TableCell className="px-1 py-2">{fmtUSD(trade.entry_price)}</TableCell>
        <TableCell className="cell-computed px-1 py-2">{fmtUSD(trade.current_price)}</TableCell>
        <TableCell className="cell-computed px-1 py-2">
          {isOpen ? fmtUSD(trade.extrinsic_value) : ""}
        </TableCell>
        <TableCell className={`cell-computed px-1 py-2 ${plClass(trade.total_pl)}`}>
          {fmtPL(trade.total_pl)}
        </TableCell>
        <TableCell className={`cell-computed px-1 py-2 ${plClass(trade.pct_pl)}`}>
          {fmtPct(trade.pct_pl)}
        </TableCell>
        <TableCell className="py-2 pr-5 pl-1 text-center">
          <div className="flex justify-end gap-1">
            {isOpen && trade.direction === "short" && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => onRoll(trade.clientKey)}
              >
                Roll
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => onEdit(trade.clientKey)}
            >
              Edit
            </Button>
          </div>
        </TableCell>
      </TableRow>
      {expanded && (
        <TableRow className="border-b-[var(--row-separator)] hover:bg-transparent">
          <TableCell colSpan={OPTION_COLUMN_COUNT} className="px-5 py-3">
            <dl className="trade-details">
              {details.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {trade.rolls.length > 0 && (
              <RollHistory trade={trade} onUndo={() => onUndoRoll(trade.clientKey)} />
            )}
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
