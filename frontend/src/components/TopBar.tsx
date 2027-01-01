import { Button } from "./ui/button";
import { nyseOpen, useClockTick, zoneDate, zoneTime } from "../hooks/useClock";

export type Tab = "dashboard" | "holdings" | "trades" | "income" | "settings";

const tabs: { id: Tab; label: string }[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "trades", label: "Options" },
  { id: "holdings", label: "Stocks" },
  { id: "income", label: "Income" },
  { id: "settings", label: "Settings" },
];

// "11:19:07 PM" is more precision than a header needs.
function shortTime(now: Date, tz: string): string {
  return zoneTime(now, tz).replace(/:\d\d(?=\s)/, "");
}

function Clocks() {
  const now = useClockTick();
  const isOpen = nyseOpen(now);

  return (
    <div className="top-bar-meta">
      <span className={`market-status ${isOpen ? "open" : "closed"}`}>
        <span className="market-status-dot" />
        {isOpen ? "Market Open" : "Market Closed"}
      </span>
      <span>
        New York {zoneDate(now, "America/New_York")}, {shortTime(now, "America/New_York")}
      </span>
      <span>Singapore {shortTime(now, "Asia/Singapore")}</span>
    </div>
  );
}

interface TopBarProps {
  active: Tab;
  onChange: (tab: Tab) => void;
  onNewTrade: () => void;
}

export function TopBar({ active, onChange, onNewTrade }: TopBarProps) {
  return (
    <header className="top-bar">
      <h1 className="top-bar-logo">Folio</h1>
      <nav className="top-bar-tabs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`top-bar-tab ${tab.id === active ? "active" : ""}`}
            aria-current={tab.id === active ? "page" : undefined}
            onClick={() => onChange(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>
      <Clocks />
      <Button type="button" variant="brand" onClick={onNewTrade}>
        + New trade
      </Button>
    </header>
  );
}
