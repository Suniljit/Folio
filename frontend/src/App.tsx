import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  createHolding,
  createOptionRoll,
  createOptionTrade,
  deleteHolding,
  deleteOptionTrade,
  getHoldings,
  getOptionTrades,
  undoOptionRoll,
  updateHolding,
  updateOptionTrade,
} from "./api";
import { DashboardView } from "./components/DashboardView";
import { HoldingModal } from "./components/HoldingModal";
import { HoldingsTable } from "./components/HoldingsTable";
import { IncomeView } from "./components/IncomeView";
import { OptionTradeModal } from "./components/OptionTradeModal";
import { OptionTradesTable, type TradesView } from "./components/OptionTradesTable";
import { PageHeader } from "./components/PageHeader";
import { RollModal } from "./components/RollModal";
import { SettingsView } from "./components/SettingsView";
import { StatCards } from "./components/StatCards";
import { TabDock, type Tab } from "./components/TabDock";
import { Toaster } from "./components/ui/sonner";
import type {
  Holding,
  HoldingsResponse,
  OptionTrade,
  OptionRollFields,
  OptionTradeFields,
  OptionTradesResponse,
  Totals,
} from "./types";

const REFRESH_INTERVAL_MS = 30_000;

type ModalState =
  | { mode: "add"; kind: "holding" }
  | { mode: "edit"; kind: "holding"; holding: Holding }
  | { mode: "add"; kind: "trade" }
  | { mode: "edit"; kind: "trade"; trade: OptionTrade }
  | null;

function withClientKeys(response: HoldingsResponse): Holding[] {
  return response.holdings.map((h) => ({ ...h, clientKey: String(h.id) }));
}

function withOptionTradeClientKeys(response: OptionTradesResponse): OptionTrade[] {
  return response.option_trades.map((t) => ({ ...t, clientKey: String(t.id) }));
}

function computeTotals(holdings: Holding[]): Totals {
  const priced = holdings.filter((h) => h.market_value !== null);
  const nothingPriced = holdings.length > 0 && priced.length === 0;
  return {
    market_value: nothingPriced ? null : priced.reduce((sum, h) => sum + (h.market_value ?? 0), 0),
    total_cost: holdings.reduce((sum, h) => sum + h.total_cost, 0),
    unrealized_pl: nothingPriced
      ? null
      : priced.reduce((sum, h) => sum + (h.unrealized_pl ?? 0), 0),
    unpriced_count: holdings.length - priced.length,
  };
}

export default function App() {
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [totals, setTotals] = useState<Totals>({
    market_value: 0,
    total_cost: 0,
    unrealized_pl: 0,
    unpriced_count: 0,
  });
  const [optionTrades, setOptionTrades] = useState<OptionTrade[]>([]);
  const [ibkrConnected, setIbkrConnected] = useState(true);
  const [holdingsLoaded, setHoldingsLoaded] = useState(false);
  const [tradesLoaded, setTradesLoaded] = useState(false);
  const [failed, setFailed] = useState({ holdings: false, trades: false });
  const [modal, setModal] = useState<ModalState>(null);
  const [rollingKey, setRollingKey] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("dashboard");
  const [tradesView, setTradesView] = useState<TradesView>({ filter: "open", expanded: [] });
  const anyModalOpen = modal !== null || rollingKey !== null;
  const modalOpenRef = useRef(anyModalOpen);

  modalOpenRef.current = anyModalOpen;
  const rollingTrade = optionTrades.find((t) => t.clientKey === rollingKey);

  const applyResponse = useCallback((response: HoldingsResponse) => {
    setHoldings(withClientKeys(response));
    setTotals(response.totals);
  }, []);

  const applyOptionTradesResponse = useCallback((response: OptionTradesResponse) => {
    setOptionTrades(withOptionTradeClientKeys(response));
    setIbkrConnected(response.ibkr_connected);
  }, []);

  useEffect(() => {
    const refresh = () => {
      getHoldings().then(
        (response) => {
          applyResponse(response);
          setHoldingsLoaded(true);
          setFailed((f) => ({ ...f, holdings: false }));
        },
        () => setFailed((f) => ({ ...f, holdings: true })),
      );
      getOptionTrades().then(
        (response) => {
          applyOptionTradesResponse(response);
          setTradesLoaded(true);
          setFailed((f) => ({ ...f, trades: false }));
        },
        () => setFailed((f) => ({ ...f, trades: true })),
      );
    };
    refresh();

    const interval = window.setInterval(() => {
      if (!modalOpenRef.current) refresh();
    }, REFRESH_INTERVAL_MS);

    return () => window.clearInterval(interval);
  }, [applyResponse, applyOptionTradesResponse]);

  type HoldingFields = Pick<
    Holding,
    "company_name" | "ticker" | "shares_owned" | "avg_price" | "fees"
  >;

  const handleAddSubmit = async (fields: HoldingFields) => {
    const created = await createHolding(fields);
    setHoldings((prev) => {
      const updated = [...prev, { ...created, clientKey: String(created.id) }];
      setTotals(computeTotals(updated));
      return updated;
    });
    setModal(null);
    toast("Holding added!");
  };

  const handleEditSubmit = async (fields: HoldingFields) => {
    if (modal?.mode !== "edit" || modal.kind !== "holding" || modal.holding.id === null) return;
    const updated = await updateHolding(modal.holding.id, fields);
    setHoldings((prev) => {
      const next = prev.map((row) =>
        row.clientKey === modal.holding.clientKey
          ? { ...updated, clientKey: String(updated.id) }
          : row,
      );
      setTotals(computeTotals(next));
      return next;
    });
    setModal(null);
    toast("Holding updated!");
  };

  const handleDeleteHolding = async () => {
    if (modal?.mode !== "edit" || modal.kind !== "holding" || modal.holding.id === null) return;
    await deleteHolding(modal.holding.id);
    setHoldings((prev) => {
      const next = prev.filter((row) => row.clientKey !== modal.holding.clientKey);
      setTotals(computeTotals(next));
      return next;
    });
    setModal(null);
    toast("Holding deleted!");
  };

  const handleAddTradeSubmit = async (fields: OptionTradeFields) => {
    const created = await createOptionTrade(fields);
    setOptionTrades((prev) => [...prev, { ...created, clientKey: String(created.id) }]);
    setModal(null);
    toast("Trade added!");
  };

  const handleEditTradeSubmit = async (fields: OptionTradeFields) => {
    if (modal?.mode !== "edit" || modal.kind !== "trade" || modal.trade.id === null) return;
    const updated = await updateOptionTrade(modal.trade.id, fields);
    setOptionTrades((prev) =>
      prev.map((row) =>
        row.clientKey === modal.trade.clientKey
          ? { ...updated, clientKey: String(updated.id) }
          : row,
      ),
    );
    setModal(null);
    toast("Trade updated!");
  };

  const handleDeleteTrade = async () => {
    if (modal?.mode !== "edit" || modal.kind !== "trade" || modal.trade.id === null) return;
    await deleteOptionTrade(modal.trade.id);
    setOptionTrades((prev) => prev.filter((row) => row.clientKey !== modal.trade.clientKey));
    setModal(null);
    toast("Trade deleted!");
  };

  const replaceTrade = (updated: Omit<OptionTrade, "clientKey">) => {
    const clientKey = String(updated.id);
    setOptionTrades((prev) =>
      prev.map((row) => (row.clientKey === clientKey ? { ...updated, clientKey } : row)),
    );
  };

  const handleRollSubmit = async (fields: OptionRollFields) => {
    if (!rollingTrade || rollingTrade.id === null) return;
    replaceTrade(await createOptionRoll(rollingTrade.id, fields));
    setRollingKey(null);
    toast("Roll recorded!");
  };

  const handleUndoRoll = async (clientKey: string) => {
    const trade = optionTrades.find((t) => t.clientKey === clientKey);
    const latest = trade?.rolls.at(-1);
    if (!trade || trade.id === null || !latest) return;
    try {
      replaceTrade(await undoOptionRoll(trade.id, latest.id));
      toast("Roll undone.");
    } catch {
      toast("Could not undo the roll.");
    }
  };

  // Never show totals before the data behind them has arrived: they would read as $0.
  const needsHoldings = tab !== "trades";
  const needsTrades = tab !== "holdings";
  const ready = (!needsHoldings || holdingsLoaded) && (!needsTrades || tradesLoaded);
  const loadFailed = (needsHoldings && failed.holdings) || (needsTrades && failed.trades);

  return (
    <div className="page">
      <div className="dashboard">
        {loadFailed && (
          <div role="alert" className="load-error mx-[38px] mt-[20px]">
            {ready
              ? "Couldn't refresh. Showing the last loaded figures; trying again every 30s."
              : "Couldn't load your data. Trying again every 30s."}
          </div>
        )}
        {!ready ? (
          <div className="dashboard-body dashboard-body-with-dock">
            <PageHeader />
            {!loadFailed && <div className="refresh-caption">Loading…</div>}
          </div>
        ) : tab === "dashboard" ? (
          <div className="dashboard-body dashboard-body-with-dock">
            <DashboardView totals={totals} holdings={holdings} optionTrades={optionTrades} />
          </div>
        ) : tab === "holdings" ? (
          <div className="dashboard-body dashboard-body-with-dock">
            <PageHeader />
            <StatCards totals={totals} />
            <div className="refresh-caption">Prices refresh every 30s.</div>
            <HoldingsTable
              holdings={holdings}
              onEdit={(clientKey) => {
                const holding = holdings.find((h) => h.clientKey === clientKey);
                if (holding) setModal({ mode: "edit", kind: "holding", holding });
              }}
              onAddOpen={() => setModal({ mode: "add", kind: "holding" })}
            />
          </div>
        ) : tab === "settings" ? (
          <div className="dashboard-body dashboard-body-with-dock">
            <PageHeader />
            <SettingsView />
          </div>
        ) : tab === "income" ? (
          <div className="dashboard-body dashboard-body-with-dock">
            <PageHeader />
            <IncomeView />
          </div>
        ) : (
          <div className="dashboard-body dashboard-body-with-dock">
            <PageHeader />
            <OptionTradesTable
              optionTrades={optionTrades}
              ibkrConnected={ibkrConnected}
              view={tradesView}
              onViewChange={setTradesView}
              onEdit={(clientKey) => {
                const trade = optionTrades.find((t) => t.clientKey === clientKey);
                if (trade) setModal({ mode: "edit", kind: "trade", trade });
              }}
              onRoll={setRollingKey}
              onUndoRoll={handleUndoRoll}
              onAddOpen={() => setModal({ mode: "add", kind: "trade" })}
              onImported={() => getOptionTrades().then(applyOptionTradesResponse)}
            />
          </div>
        )}
        <TabDock active={tab} onChange={setTab} />
      </div>
      <HoldingModal
        open={modal?.kind === "holding"}
        mode={modal?.mode ?? "add"}
        initialValues={
          modal?.mode === "edit" && modal.kind === "holding" ? modal.holding : undefined
        }
        onClose={() => setModal(null)}
        onSubmit={modal?.mode === "edit" ? handleEditSubmit : handleAddSubmit}
        onDelete={
          modal?.mode === "edit" && modal.kind === "holding" ? handleDeleteHolding : undefined
        }
      />
      <OptionTradeModal
        open={modal?.kind === "trade"}
        mode={modal?.mode ?? "add"}
        initialValues={modal?.mode === "edit" && modal.kind === "trade" ? modal.trade : undefined}
        onClose={() => setModal(null)}
        onSubmit={modal?.mode === "edit" ? handleEditTradeSubmit : handleAddTradeSubmit}
        onDelete={modal?.mode === "edit" && modal.kind === "trade" ? handleDeleteTrade : undefined}
      />
      <RollModal
        trade={rollingTrade}
        onClose={() => setRollingKey(null)}
        onSubmit={handleRollSubmit}
      />
      <Toaster position="bottom-right" />
    </div>
  );
}
