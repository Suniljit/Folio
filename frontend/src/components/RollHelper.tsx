import { useState } from "react";
import { getRollCandidates } from "../api";
import { fmtPL, fmtUSD, plClass } from "../format";
import { shortDate } from "../trades";
import type { OptionTrade, RollCandidate, RollCandidates } from "../types";

interface RollHelperProps {
  trade: OptionTrade;
  /** Fills the roll form with a strike and the prices shown for it. */
  onPick: (candidate: RollCandidate, buybackPrice: number) => void;
}

const cell = "px-1.5 py-1.5 text-right tabular-nums";

export function RollHelper({ trade, onPick }: RollHelperProps) {
  const [data, setData] = useState<RollCandidates | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState("");

  const load = async () => {
    if (trade.id === null) return;
    setLoading(true);
    setError("");
    try {
      setData(await getRollCandidates(trade.id));
      setPicked("");
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : "Could not get strikes.");
    } finally {
      setLoading(false);
    }
  };

  const anyOld =
    data !== null && (!data.buyback_live || data.candidates.some((candidate) => !candidate.live));

  return (
    <fieldset className="modal-group">
      <legend>Roll helper</legend>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {data
            ? `Buy back at ${fmtUSD(data.buyback_price)}${data.buyback_live ? "" : "*"}. Breakeven now ${fmtUSD(trade.breakeven)}.`
            : `Later expiries at this strike and ${trade.option_type === "call" ? "higher" : "lower"}, from TWS.`}
        </p>
        <button type="button" className="trade-filter shrink-0" onClick={load} disabled={loading}>
          {loading ? "Asking TWS…" : data ? "Refresh" : "Find strikes"}
        </button>
      </div>
      {error && (
        <div role="alert" className="modal-error">
          {error}
        </div>
      )}
      {data && data.candidates.length === 0 && (
        <p className="text-sm text-muted-foreground">TWS has no prices for later strikes.</p>
      )}
      {data && data.candidates.length > 0 && (
        <>
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="px-1.5 py-1 text-left font-medium">Expires</th>
                {["Strike", "Delta", "Sell at", "Net credit", "Breakeven"].map((label) => (
                  <th key={label} className="px-1.5 py-1 text-right font-medium">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.candidates.map((candidate) => {
                const key = `${candidate.expiration_date} ${candidate.strike}`;
                const pick = () => {
                  setPicked(key);
                  onPick(candidate, data.buyback_price);
                };
                return (
                  <tr
                    key={key}
                    onClick={pick}
                    aria-selected={picked === key}
                    className={`cursor-pointer border-t border-[var(--row-separator)] ${
                      picked === key ? "bg-[var(--color-line-strong)]" : ""
                    }`}
                  >
                    <td className="px-1.5 py-1.5 text-left whitespace-nowrap">
                      {/* A button, so the row can be chosen from the keyboard. */}
                      <button
                        type="button"
                        className="cursor-pointer underline underline-offset-2"
                        aria-label={`Use ${candidate.strike} expiring ${shortDate(candidate.expiration_date, true)}`}
                      >
                        {shortDate(candidate.expiration_date)}
                      </button>
                    </td>
                    <td className={cell}>{candidate.strike}</td>
                    <td className={cell}>
                      {candidate.delta === null ? "n/a" : Math.abs(candidate.delta).toFixed(2)}
                    </td>
                    <td className={cell}>
                      {fmtUSD(candidate.premium)}
                      {candidate.live ? "" : "*"}
                    </td>
                    <td className={`${cell} ${plClass(candidate.net_credit)}`}>
                      {fmtPL(candidate.net_credit)}
                    </td>
                    <td className={cell}>{fmtUSD(candidate.breakeven)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground">
            Pick one to fill in the form. Net credit is for the whole position, before the new fees.
            {anyOld && " * No bid and ask right now, so this is an older price."}
          </p>
        </>
      )}
    </fieldset>
  );
}
