import { fmtPL, fmtUSD, plClass } from "../format";
import { positionTheta } from "../trades";
import type { OptionTrade } from "../types";

function sum(values: (number | null)[]): number | null {
  const known = values.filter((v) => v !== null);
  return known.length === 0 && values.length > 0 ? null : known.reduce((a, b) => a + b, 0);
}

export function OptionsSummary({ optionTrades }: { optionTrades: OptionTrade[] }) {
  const open = optionTrades.filter((t) => t.status === "open");
  const openPl = sum(open.map((t) => t.total_pl));
  const theta = sum(open.map(positionTheta));
  const unpriced = open.filter((t) => t.total_pl === null).length;
  const soon = open.filter((t) => t.remaining_dte <= 7);
  const past = soon.filter((t) => t.remaining_dte < 0).length;

  const items = [
    {
      label: "Open P/L",
      value: fmtPL(openPl),
      tone: plClass(openPl),
      note: unpriced ? `${unpriced} without a price` : `${open.length} open`,
    },
    {
      label: "Buying power used",
      value: fmtUSD(sum(open.map((t) => t.buying_power))),
      tone: "",
      note: `${open.length} open`,
    },
    {
      label: "Theta per day",
      value: fmtPL(theta),
      tone: plClass(theta),
      note: "time decay, from IBKR",
    },
    {
      label: "Expiring in 7 days",
      value: String(soon.length),
      tone: soon.length ? "text-[var(--color-warning)]" : "",
      note: past ? `${past} past expiry` : "none past expiry",
    },
  ];

  return (
    <dl className="summary-strip">
      {items.map((item) => (
        <div key={item.label}>
          <dt>{item.label}</dt>
          <dd className={item.tone}>{item.value}</dd>
          <dd className="refresh-caption">{item.note}</dd>
        </div>
      ))}
    </dl>
  );
}
