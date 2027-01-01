import { useState } from "react";
import { fmtPL, fmtUSD, plClass } from "../format";
import { Button } from "./ui/button";
import type { OptionTrade } from "../types";

interface RollHistoryProps {
  trade: OptionTrade;
  onUndo: () => void;
}

export function RollHistory({ trade, onUndo }: RollHistoryProps) {
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="roll-history">
      <h4>Rolls</h4>
      <ol>
        {trade.rolls.map((roll) => (
          <li key={roll.id}>
            <span>{roll.roll_date}</span>
            <span>
              {roll.assigned
                ? `Assigned at ${fmtUSD(roll.old_strike)}, shares sold at ${fmtUSD(roll.share_sale_price)}`
                : `Bought back ${fmtUSD(roll.old_strike)} strike at ${fmtUSD(roll.buyback_price)}`}
              {`, sold ${fmtUSD(roll.new_strike)} strike at ${fmtUSD(roll.new_premium)}, fees ${fmtUSD(roll.fees)}`}
            </span>
            <span className={plClass(roll.net)}>{fmtPL(roll.net)}</span>
          </li>
        ))}
      </ol>
      {trade.status === "open" && (
        <Button
          type="button"
          variant={confirming ? "destructive" : "outline"}
          size="xs"
          onClick={() => {
            if (confirming) onUndo();
            setConfirming(!confirming);
          }}
        >
          {confirming ? "Confirm undo" : "Undo latest roll"}
        </Button>
      )}
    </div>
  );
}
