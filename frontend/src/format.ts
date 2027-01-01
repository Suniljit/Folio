// A null value means there is no price to compute from; never show it as $0.
const MISSING = "n/a";

export function fmtUSD(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return MISSING;
  const sign = n < 0 ? "-" : "";
  return (
    sign +
    "$" +
    Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  );
}

export function fmtPL(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return MISSING;
  const sign = n >= 0 ? "+" : "-";
  return (
    sign +
    "$" +
    Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  );
}

// For the large summary figures, where cents are noise.
const whole = (n: number) => Math.round(Math.abs(n)).toLocaleString("en-US");

export function fmtUSDWhole(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return MISSING;
  return `${Math.round(n) < 0 ? "-" : ""}$${whole(n)}`;
}

export function fmtPLWhole(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return MISSING;
  return `${Math.round(n) >= 0 ? "+" : "-"}$${whole(n)}`;
}

export function fmtPct(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return MISSING;
  const sign = n >= 0 ? "+" : "-";
  return sign + Math.abs(n * 100).toFixed(2) + "%";
}

export function plClass(n: number | null): string {
  if (n === null) return "";
  return n >= 0 ? "positive" : "negative";
}
