from unittest.mock import patch

import pytest
from sqlmodel import create_engine

from backend import db


@pytest.fixture
def temp_engine(tmp_path, monkeypatch):
    db_path = tmp_path / "test_portfolio.db"
    engine = create_engine(f"sqlite:///{db_path}")
    monkeypatch.setattr(db, "DB_PATH", db_path)
    monkeypatch.setattr(db, "engine", engine)
    return engine


@pytest.fixture
def client(temp_engine):
    from fastapi.testclient import TestClient

    from backend.api import holdings as holdings_api
    from backend.api import options_trades as options_trades_api
    from backend.main import app

    holdings_api._price_cache.clear()
    options_trades_api._price_cache.clear()
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def stock_price():
    """No network: the option stock price fallback finds nothing unless a test says otherwise."""
    with patch(
        "backend.api.options_trades.fetch_prices", side_effect=lambda t: {t[0]: None}
    ) as mock:
        yield mock
