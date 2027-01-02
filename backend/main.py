import asyncio
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from backend.api.companies import router as companies_router
from backend.api.events import router as events_router
from backend.api.holdings import router as holdings_router
from backend.api.ibkr_import import router as ibkr_import_router
from backend.api.insights import router as insights_router
from backend.api.options_trades import router as options_trades_router
from backend.api.settings import router as settings_router
from backend.api.stock_transactions import router as stock_transactions_router
from backend.backup import back_up_regularly, try_back_up
from backend.db import init_db


@asynccontextmanager
async def lifespan(app: FastAPI):
    try_back_up()  # before any schema change
    init_db()
    backups = asyncio.create_task(back_up_regularly())
    yield
    backups.cancel()


app = FastAPI(title="Folio", lifespan=lifespan)

# Only answer to local names, so a website that points its own domain at
# 127.0.0.1 (DNS rebinding) cannot read or change anything.
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(events_router)
app.include_router(holdings_router)
app.include_router(companies_router)
app.include_router(options_trades_router)
app.include_router(settings_router)
app.include_router(ibkr_import_router)
app.include_router(stock_transactions_router)


@app.exception_handler(RequestValidationError)
def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    # Leave out the submitted values, which can include the IBKR token.
    errors = [{k: e[k] for k in ("type", "loc", "msg")} for e in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": errors})


app.include_router(insights_router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


FRONTEND_DIST = Path(__file__).parent.parent / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
