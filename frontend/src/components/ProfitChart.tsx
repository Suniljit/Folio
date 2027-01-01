import { useState } from "react";
import { fmtPL, fmtPLWhole, plClass } from "../format";
import { shortDate } from "../trades";
import type { ResultsResponse } from "../types";

const WIDTH = 600;
const HEIGHT = 140;
const PAD = 8;

const time = (day: string) => new Date(day).getTime();

/** Running profit of finished trades, with the sizes of a usual win and loss. */
export function ProfitChart({ results }: { results: ResultsResponse }) {
  const { running } = results;
  const [hovered, setHovered] = useState<number | null>(null);

  const first = time(running[0]?.date ?? "");
  const span = time(running.at(-1)?.date ?? "") - first;
  // Zero is always in view, so a loss reads as one.
  const totals = running.map((p) => p.total);
  const high = Math.max(0, ...totals);
  const low = Math.min(0, ...totals);
  const x = (day: string) =>
    span ? PAD + ((time(day) - first) / span) * (WIDTH - 2 * PAD) : WIDTH / 2;
  const y = (value: number) => PAD + ((high - value) / (high - low || 1)) * (HEIGHT - 2 * PAD);

  const last = running.at(-1);
  const shown = hovered === null ? last : running[hovered];
  if (!last || !shown) return null;

  const days = results.average_days_held;
  const stats = [
    {
      label: "Average win",
      value: results.average_win === null ? "none" : fmtPLWhole(results.average_win),
      tone: plClass(results.average_win),
    },
    {
      label: "Average loss",
      value: results.average_loss === null ? "none" : fmtPLWhole(results.average_loss),
      tone: plClass(results.average_loss),
    },
    {
      label: "Average days held",
      value:
        days === null ? "n/a" : `${Math.round(days)} ${Math.round(days) === 1 ? "day" : "days"}`,
      tone: "",
    },
  ];

  return (
    <>
      <div className="holdings-panel profit-chart">
        <p className="refresh-caption">
          {hovered === null ? "Running profit to " : ""}
          {shortDate(shown.date, true)}:{" "}
          <b className={plClass(shown.total)}>{fmtPL(shown.total)}</b>
          {hovered !== null && ` (${fmtPL(shown.pl)} that day)`}
        </p>
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={`Running profit from ${shortDate(running[0].date, true)} to ${shortDate(last.date, true)}: ${fmtPL(last.total)}`}
          onPointerLeave={() => setHovered(null)}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const at = ((e.clientX - box.left) / box.width) * WIDTH;
            const gaps = running.map((p) => Math.abs(x(p.date) - at));
            setHovered(gaps.indexOf(Math.min(...gaps)));
          }}
        >
          <line className="profit-zero" x1={0} x2={WIDTH} y1={y(0)} y2={y(0)} />
          <polyline
            className="profit-line"
            points={running.map((p) => `${x(p.date)},${y(p.total)}`).join(" ")}
          />
          {hovered !== null && (
            <line
              className="profit-zero"
              x1={x(shown.date)}
              x2={x(shown.date)}
              y1={0}
              y2={HEIGHT}
            />
          )}
          <circle className="profit-dot" cx={x(shown.date)} cy={y(shown.total)} r={5} />
        </svg>
      </div>
      <dl className="summary-strip">
        {stats.map((item) => (
          <div key={item.label}>
            <dt>{item.label}</dt>
            <dd className={item.tone}>{item.value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
