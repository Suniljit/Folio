import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  createHolding,
  createOptionRoll,
  createOptionTrade,
  deleteHolding,
  deleteOptionTrade,
  getEvents,
  getHoldings,
  getOptionTrades,
  undoOptionRoll,
  updateHolding,
  updateOptionTrade,
} from "./api";
import { AssignDialog } from "./components/AssignDialog";
import { CloseTradeDialog } from "./components/CloseTradeDialog";
import { HoldingModal } from "./components/HoldingModal";
import { HoldingsTable } from "./components/HoldingsTable";
import { IncomeView } from "./components/IncomeView";
import { OptionTradeModal } from "./components/OptionTradeModal";
import { OptionTradesTable, type TradesView } from "./components/OptionTradesTable";
import { RollModal } from "./components/RollModal";
import { SettingsView } from "./components/SettingsView";
import { StockHistory } from "./components/StockHistory";
import { TodayView } from "./components/TodayView";
import { TopBar, type Tab } from "./components/TopBar";
import { Toaster } from "./components/ui/sonner";
import { EventsContext } from "./events";
import { withEarningsFlag } from "./flags";
import { contractName, tradeFields } from "./trades";
import { localToday } from "./lib/utils";
import type {
  Holding,
  HoldingsResponse,
  OptionTrade,
  OptionRollFields,
  OptionTradeFields,
  OptionTradesResponse,
  TickerEvents,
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
  const moved = holdings.filter((h) => h.day_value_change !== null);
  const dayChange = moved.reduce((sum, h) => sum + (h.day_value_change ?? 0), 0);
  const previousValue = moved.reduce(
    (sum, h) => sum + (h.market_value ?? 0) - (h.day_value_change ?? 0),
    0,
  );
  return {
    market_value: nothingPriced ? null : priced.reduce((sum, h) => sum + (h.market_value ?? 0), 0),
    total_cost: holdings.reduce((sum, h) => sum + h.total_cost, 0),
    unrealized_pl: nothingPriced
      ? null
      : priced.reduce((sum, h) => sum + (h.unrealized_pl ?? 0), 0),
    unpriced_count: holdings.length - priced.length,
    day_change: holdings.length > 0 && moved.length === 0 ? null : dayChange,
    day_change_pct: previousValue > 0 ? dayChange / previousValue : null,
    day_unknown_count: holdings.length - moved.length,
  };
}

export default function App() {
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [totals, setTotals] = useState<Totals>({
    market_value: 0,
    total_cost: 0,
    unrealized_pl: 0,
    unpriced_count: 0,
    day_change: 0,
    day_change_pct: null,
    day_unknown_count: 0,
  });
  const [storedTrades, setOptionTrades] = useState<OptionTrade[]>([]);
  const [ibkrConnected, setIbkrConnected] = useState(true);
  const [events, setEvents] = useState<Record<string, TickerEvents>>({});
  const optionTrades = useMemo(
    () => storedTrades.map((t) => withEarningsFlag(t, events)),
    [storedTrades, events],
  );
  const [holdingsLoaded, setHoldingsLoaded] = useState(false);
  const [tradesLoaded, setTradesLoaded] = useState(false);
  const [failed, setFailed] = useState({ holdings: false, trades: false });
  const [modal, setModal] = useState<ModalState>(null);
  const [rollingKey, setRollingKey] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("dashboard");
  const [tradesView, setTradesView] = useState<TradesView>({ filter: "open", selected: null });
  const [closingKey, setClosingKey] = useState<string | null>(null);
  const [assigningKey, setAssigningKey] = useState<string | null>(null);
  const anyModalOpen =
    modal !== null || rollingKey !== null || closingKey !== null || assigningKey !== null;
  const modalOpenRef = useRef(anyModalOpen);

  modalOpenRef.current = anyModalOpen;
  // Numbers each holdings request, so a slow older answer can't replace a newer one.
  const holdingsRequest = useRef(0);
  const rollingTrade = optionTrades.find((t) => t.clientKey === rollingKey);
  const closingTrade = optionTrades.find((t) => t.clientKey === closingKey);
  const assigningTrade = optionTrades.find((t) => t.clientKey === assigningKey);

  const applyResponse = useCallback((response: HoldingsResponse) => {
    setHoldings(withClientKeys(response));
    setTotals(response.totals);
  }, []);

  const applyOptionTradesResponse = useCallback((response: OptionTradesResponse) => {
    setOptionTrades(withOptionTradeClientKeys(response));
    setIbkrConnected(response.ibkr_connected);
  }, []);

  const refreshHoldings = useCallback(() => {
    const request = ++holdingsRequest.current;
    getHoldings().then(
      (response) => {
        if (request !== holdingsRequest.current) return;
        applyResponse(response);
        setHoldingsLoaded(true);
        setFailed((f) => ({ ...f, holdings: false }));
      },
      () => {
        if (request !== holdingsRequest.current) return;
        setFailed((f) => ({ ...f, holdings: true }));
      },
    );
  }, [applyResponse]);

  useEffect(() => {
    const refresh = () => {
      refreshHoldings();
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
  }, [refreshHoldings, applyOptionTradesResponse]);

  // Fetched apart from prices, so a slow lookup never holds them up. Runs again
  // as soon as a new ticker appears.
  const tickers = [...holdings, ...optionTrades.filter((t) => t.status === "open")]
    .map((row) => row.ticker.toUpperCase())
    .sort();
  const tickerKey = [...new Set(tickers)].join();

  useEffect(() => {
    if (!tickerKey) return;
    const refresh = async () => {
      try {
        setEvents((await getEvents()).events);
      } catch {
        // Keep the dates already shown.
      }
    };
    refresh();
    const interval = window.setInterval(refresh, REFRESH_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [tickerKey]);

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
    refreshHoldings();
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
    refreshHoldings();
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
    refreshHoldings();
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

  const handleCloseSubmit = async (fields: OptionTradeFields) => {
    if (!closingTrade || closingTrade.id === null) return;
    replaceTrade(await updateOptionTrade(closingTrade.id, fields));
    setClosingKey(null);
    toast("Position closed.");
  };

  // Expired and assigned offer an undo, as neither asks "are you sure".
  const handleFinish = async (
    clientKey: string,
    status: "expired" | "assigned",
    extra: Partial<OptionTradeFields> = {},
  ) => {
    const trade = optionTrades.find((t) => t.clientKey === clientKey);
    if (!trade || trade.id === null) return;
    const { id } = trade;
    const today = localToday();
    const fields = tradeFields(trade);
    const closeDate = trade.expiration_date < today ? trade.expiration_date : today;
    try {
      replaceTrade(
        await updateOptionTrade(id, { ...fields, status, close_date: closeDate, ...extra }),
      );
    } catch {
      toast(`Could not mark ${contractName(trade)} ${status}.`);
      return;
    }
    toast(`${contractName(trade)} marked ${status}.`, {
      action: {
        label: "Undo",
        onClick: () => {
          updateOptionTrade(id, fields).then(replaceTrade, () => toast("Could not undo."));
        },
      },
    });
  };

  // Never show totals before the data behind them has arrived: they would read as $0.
  const needsHoldings = tab !== "trades";
  const needsTrades = tab !== "holdings";
  const ready = (!needsHoldings || holdingsLoaded) && (!needsTrades || tradesLoaded);
  const loadFailed = (needsHoldings && failed.holdings) || (needsTrades && failed.trades);

  return (
    <EventsContext.Provider value={events}>
      <div className="page">
        <TopBar
          active={tab}
          onChange={setTab}
          onNewTrade={() => setModal({ mode: "add", kind: "trade" })}
        />
        <main>
          {loadFailed && (
            <div role="alert" className="load-error mx-[24px] mt-[20px]">
              {ready
                ? "Couldn't refresh. Showing the last loaded figures; trying again every 30s."
                : "Couldn't load your data. Trying again every 30s."}
            </div>
          )}
          {!ready ? (
            <div className="dashboard-body">
              {!loadFailed && <div className="refresh-caption">Loading…</div>}
            </div>
          ) : tab === "dashboard" ? (
            <div className="dashboard-body">
              <TodayView
                totals={totals}
                holdings={holdings}
                optionTrades={optionTrades}
                ibkrConnected={ibkrConnected}
                onOpenTrade={(clientKey) => {
                  setTradesView({ filter: "open", selected: clientKey });
                  setTab("trades");
                }}
                onClose={setClosingKey}
                onRoll={setRollingKey}
                onExpire={(clientKey) => handleFinish(clientKey, "expired")}
              />
            </div>
          ) : tab === "holdings" ? (
            <div className="dashboard-body">
              <HoldingsTable
                holdings={holdings}
                totals={totals}
                onEdit={(clientKey) => {
                  const holding = holdings.find((h) => h.clientKey === clientKey);
                  if (holding) setModal({ mode: "edit", kind: "holding", holding });
                }}
                onAddOpen={() => setModal({ mode: "add", kind: "holding" })}
              />
              <StockHistory
                onImported={() => {
                  refreshHoldings();
                  getOptionTrades().then(applyOptionTradesResponse, () => {});
                }}
              />
            </div>
          ) : tab === "settings" ? (
            <div className="dashboard-body">
              <SettingsView
                onRulesSaved={() => getOptionTrades().then(applyOptionTradesResponse, () => {})}
              />
            </div>
          ) : tab === "income" ? (
            <div className="dashboard-body">
              <IncomeView />
            </div>
          ) : (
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
              onClose={setClosingKey}
              onExpire={(clientKey) => handleFinish(clientKey, "expired")}
              onAssign={(clientKey) => {
                // A sold put delivers shares, so ask what they were sold for.
                const trade = optionTrades.find((t) => t.clientKey === clientKey);
                if (trade?.option_type === "put") setAssigningKey(clientKey);
                else handleFinish(clientKey, "assigned");
              }}
              onUndoRoll={handleUndoRoll}
              onImported={() => getOptionTrades().then(applyOptionTradesResponse)}
            />
          )}
        </main>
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
          onDelete={
            modal?.mode === "edit" && modal.kind === "trade" ? handleDeleteTrade : undefined
          }
        />
        <RollModal
          trade={rollingTrade}
          onClose={() => setRollingKey(null)}
          onSubmit={handleRollSubmit}
        />
        {assigningTrade && (
          <AssignDialog
            trade={assigningTrade}
            onClose={() => setAssigningKey(null)}
            onSubmit={async (extra) => {
              await handleFinish(assigningTrade.clientKey, "assigned", extra);
              setAssigningKey(null);
            }}
          />
        )}
        {closingTrade && (
          <CloseTradeDialog
            trade={closingTrade}
            onClose={() => setClosingKey(null)}
            onSubmit={handleCloseSubmit}
          />
        )}
        <Toaster position="bottom-right" />
      </div>
    </EventsContext.Provider>
  );
}
