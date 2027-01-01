from unittest.mock import patch

import keyring
import pytest
from keyring.backend import KeyringBackend
from keyring.errors import PasswordDeleteError
from sqlmodel import create_engine

from backend import db


class MemoryKeyring(KeyringBackend):
    priority = 1  # type: ignore[assignment]

    def __init__(self):
        self.store: dict[tuple[str, str], str] = {}

    def get_password(self, service, username):
        return self.store.get((service, username))

    def set_password(self, service, username, password):
        self.store[(service, username)] = password

    def delete_password(self, service, username):
        if self.store.pop((service, username), None) is None:
            raise PasswordDeleteError(username)


@pytest.fixture(autouse=True)
def memory_keyring():
    """Tests never touch the real system keychain."""
    previous = keyring.get_keyring()
    backend = MemoryKeyring()
    keyring.set_keyring(backend)
    yield backend
    keyring.set_keyring(previous)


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
    with TestClient(app, base_url="http://127.0.0.1") as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def stock_price():
    """No network: the option stock price fallback finds nothing unless a test says otherwise."""
    with patch(
        "backend.api.options_trades.fetch_prices", side_effect=lambda t: {t[0]: None}
    ) as mock:
        yield mock
