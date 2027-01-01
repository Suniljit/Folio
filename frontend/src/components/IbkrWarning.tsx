import type { ReactNode } from "react";

export function IbkrWarning({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`load-error text-[var(--color-warning)] ${className}`} role="status">
      {children}
    </div>
  );
}
