# Folio

A personal tracker for option trades and stock holdings: a FastAPI JSON API backend with a React SPA frontend.

## Features

- Live stock prices via [yfinance](https://github.com/ranaroussi/yfinance) (auto-refreshes every 30 seconds)
- Live options mark prices via Interactive Brokers (requires TWS running locally — see [Prerequisites](#prerequisites))
- Import option trades from Interactive Brokers (see [docs/ibkr-tws-setup.md](docs/ibkr-tws-setup.md#importing-trades-flex-web-service))
- Option trades with rolls, needs-action flags, premium income and exposure by ticker and industry
- Add and edit trades and holdings in dialogs; automatic database backups
- Calculated columns (Current Price, Total Cost, Market Value, Unrealized P&L) update automatically
- Portfolio summary: total market value, total cost, and total unrealized P&L
- Persistent storage in a local SQLite file (`portfolio.db`)

## Prerequisites

- Python 3.13+
- [uv](https://docs.astral.sh/uv/) for Python dependency management
- Node.js + npm for the frontend
- For options pricing: an Interactive Brokers account with Trader Workstation (TWS) or IB Gateway running locally and API access enabled. Without it, the Options tab shows an "IBKR not connected" banner and prices show as `n/a`. See [docs/ibkr-tws-setup.md](docs/ibkr-tws-setup.md) for setup and set the connection in the app's Settings tab.

## Quickstart

```bash
# Install backend dependencies
uv sync

# Build the frontend (only needed once, or after frontend changes)
cd frontend && npm install && npm run build && cd ..

# Run the app
uv run uvicorn backend.main:app
```

The app opens at `http://localhost:8000`.

### Active frontend development

Run two servers instead of building the frontend each time:

```bash
# Terminal 1 — backend, with auto-reload
uv run uvicorn backend.main:app --reload --port 8000

# Terminal 2 — frontend dev server (proxies /api to :8000)
cd frontend && npm run dev
```

Open `http://localhost:5173`.

## macOS desktop app

Folio can also run as a native-feeling macOS app via Electron, which wraps the existing backend/frontend and spawns them automatically instead of requiring manual server commands.

```bash
# Install root-level Electron dependencies (only needed once)
npm install

# Run the desktop app in dev mode (spawns backend + frontend dev servers automatically)
npm run electron:dev

# Build a distributable .dmg (frontend build + backend freeze + packaging)
npm run electron:build
```

The packaged app is unsigned (personal use only, no Apple Developer account) — on first launch, right-click the app and choose **Open** to bypass Gatekeeper. See [ADR 009](docs/adr/009-electron-desktop-packaging.md) for details, including where the packaged app stores its data.

## Project layout

```
folio/
├── electron/         # desktop app: starts the backend and opens the window
├── backend/          # FastAPI app, SQLite models and migrations, price and IBKR clients
├── frontend/         # React app (Vite)
├── scripts/demo.py   # the app on made-up data
├── tests/            # pytest suite for the API
└── docs/             # user guide, IBKR setup, decision records (adr/)
```

## Usage

See the [user guide](docs/user-guide.md).

## Tooling

Backend (run from repo root):

| Tool | Command |
|------|---------|
| Tests | `uv run pytest` |
| Lint | `uv run ruff check .` |
| Format | `uv run ruff format .` |
| Type check | `uv run ty check` |

Frontend (run from `frontend/`):

| Tool | Command |
|------|---------|
| Tests | `npm run test` |
| Lint | `npm run lint` |
| Format | `npm run format` (check only: `npm run format:check`) |
| Type check | `npm run build` (runs `tsc -b` before bundling) |

## Further reading

See the [user guide](docs/user-guide.md), the decision records in [docs/adr](docs/adr), and [docs/ibkr-tws-setup.md](docs/ibkr-tws-setup.md) for IBKR/TWS setup.
