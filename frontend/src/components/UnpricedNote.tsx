export function UnpricedNote({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <div className="refresh-caption">
      No price for {count} {count === 1 ? "holding" : "holdings"}, so value and P/L leave{" "}
      {count === 1 ? "it" : "them"} out.
    </div>
  );
}
