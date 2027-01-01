import { TickerDates } from "./TickerDates";
import { TableCell, TableRow } from "./ui/table";
import { flagLabel } from "../flags";
import { fmtPct, fmtPL, fmtUSD, plClass } from "../format";
import { contractName, shortDate } from "../trades";
import type { OptionTrade } from "../types";

interface OptionTradeRowProps {
  trade: OptionTrade;
  /** The columns for finished trades differ from those for open ones. */
  finished: boolean;
  selected: boolean;
  onSelect: (clientKey: string) => void;
}

// Green when the stock is on the side of the strike that suits the position.
function distanceClass(trade: OptionTrade): string {
  if (trade.strike_distance === null) return "";
  const wantsAbove = (trade.option_type === "put") === (trade.direction === "short");
  return plClass(wantsAbove ? trade.strike_distance : -trade.strike_distance);
}

function wholePct(n: number | null): string {
  return n === null ? "n/a" : `${Math.round(n * 100)}%`;
}

export function OptionTradeRow({ trade, finished, selected, onSelect }: OptionTradeRowProps) {
  const isOpen = trade.status === "open";
  const number = "px-2 py-2 text-right tabular-nums";

  return (
    <TableRow
      className={`cursor-pointer border-b-[var(--row-separator)] ${
        selected ? "bg-[var(--color-selected)] hover:bg-[var(--color-selected)]" : ""
      }`}
      onClick={() => onSelect(trade.clientKey)}
    >
      <TableCell className="py-2 pr-2 pl-4">
        <div className="flex items-baseline gap-2">
          {/* The click reaches the row, so the button needs no handler of its own. */}
          <button type="button" className="position-toggle" aria-expanded={selected}>
            <span className="font-semibold text-[var(--color-brand)]">{contractName(trade)}</span>
          </button>
          <span className="refresh-caption">
            ×{trade.contracts}
            {trade.direction === "long" && " bought"} · {shortDate(trade.expiration_date, finished)}
          </span>
        </div>
        {isOpen && <TickerDates ticker={trade.ticker} expiry={trade.expiration_date} />}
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
      {finished ? (
        <>
          <TableCell className={number}>
            <span className="status-badge">{trade.status}</span>
          </TableCell>
          <TableCell className={number}>
            {trade.close_date ? shortDate(trade.close_date, true) : "n/a"}
          </TableCell>
          <TableCell className={number}>{fmtUSD(trade.entry_price)}</TableCell>
          <TableCell className={number}>{fmtUSD(trade.current_price)}</TableCell>
        </>
      ) : (
        <>
          <TableCell className={number}>
            {!isOpen ? (
              <span className="status-badge">{trade.status}</span>
            ) : trade.remaining_dte < 0 ? (
              <span className="status-badge status-badge-warning">past expiry</span>
            ) : (
              trade.remaining_dte
            )}
          </TableCell>
          <TableCell className={number}>
            {fmtUSD(trade.underlying_price)}
            {trade.strike_distance !== null && (
              <span className={`ml-1.5 text-xs ${distanceClass(trade)}`}>
                {trade.strike_distance >= 0 ? "+" : ""}
                {wholePct(trade.strike_distance)}
              </span>
            )}
          </TableCell>
          <TableCell className={number}>{fmtUSD(trade.current_price)}</TableCell>
          <TableCell className={number}>{fmtUSD(trade.extrinsic_value)}</TableCell>
          <TableCell className={number}>
            {trade.delta === null ? "n/a" : Math.abs(trade.delta).toFixed(2)}
          </TableCell>
        </>
      )}
      <TableCell className={`${number} ${plClass(trade.total_pl)}`}>
        {fmtPL(trade.total_pl)}
      </TableCell>
      <TableCell className={`${number} pr-4 ${plClass(trade.pct_of_premium)}`}>
        {finished ? fmtPct(trade.pct_of_premium) : wholePct(trade.pct_of_premium)}
      </TableCell>
    </TableRow>
  );
}
