import json
import stat
from unittest.mock import patch

from keyring.errors import NoKeyringError

from backend import db

TOKEN = "123456789012345678901234"


def payload(**overrides) -> dict:
    body = {"host": "127.0.0.1", "port": 4001, "client_id": 5, "flex_query_id": "987654"}
    body.update(overrides)
    return body


def test_defaults_come_from_environment(client, monkeypatch):
    monkeypatch.setenv("FOLIO_IBKR_PORT", "7497")

    body = client.get("/api/settings/ibkr").json()

    assert body["port"] == 7497
    assert body["has_flex_token"] is False


def test_saved_settings_are_returned_and_the_token_is_not(client, memory_keyring):
    response = client.put("/api/settings/ibkr", json=payload(flex_token=TOKEN))

    assert response.status_code == 200
    assert response.json()["port"] == 4001
    assert response.json()["has_flex_token"] is True
    assert TOKEN not in response.text
    assert TOKEN not in client.get("/api/settings/ibkr").text
    assert list(memory_keyring.store.values()) == [TOKEN]


def test_token_is_not_written_to_disk(client):
    client.put("/api/settings/ibkr", json=payload(flex_token=TOKEN))

    path = db.DB_PATH.parent / "settings.json"
    assert TOKEN not in path.read_text()
    assert json.loads(path.read_text())["flex_query_id"] == "987654"
    assert stat.S_IMODE(path.stat().st_mode) == 0o600


def test_omitted_token_is_kept_and_empty_token_removes_it(client, memory_keyring):
    client.put("/api/settings/ibkr", json=payload(flex_token=TOKEN))

    assert client.put("/api/settings/ibkr", json=payload()).json()["has_flex_token"] is True
    removed = client.put("/api/settings/ibkr", json=payload(flex_token=""))

    assert removed.json()["has_flex_token"] is False
    assert memory_keyring.store == {}


def test_validation_errors_do_not_echo_the_token(client):
    response = client.put("/api/settings/ibkr", json=payload(flex_token="secret token!"))

    assert response.status_code == 422
    assert "secret token" not in response.text


def test_keychain_failure_saves_nothing(client):
    with patch("keyring.set_password", side_effect=NoKeyringError()):
        response = client.put("/api/settings/ibkr", json=payload(flex_token=TOKEN))

    assert response.status_code == 503
    assert not (db.DB_PATH.parent / "settings.json").exists()


def test_requests_for_other_host_names_are_refused(client):
    response = client.get("/api/settings/ibkr", headers={"host": "evil.example"})

    assert response.status_code == 400


def test_closing_rules_are_saved_without_losing_the_connection(client):
    assert client.get("/api/settings/alerts").json()["profit_pct"] == 80
    client.put("/api/settings/ibkr", json={"host": "127.0.0.1", "port": 4001, "client_id": 5})

    rules = client.get("/api/settings/alerts").json() | {"early_days": 7}
    assert client.put("/api/settings/alerts", json=rules).status_code == 200
    client.put("/api/settings/ibkr", json={"host": "127.0.0.1", "port": 4002, "client_id": 5})

    assert client.get("/api/settings/alerts").json()["early_days"] == 7
    assert client.get("/api/settings/ibkr").json()["port"] == 4002


def test_closing_rules_reject_nonsense(client):
    rules = client.get("/api/settings/alerts").json() | {"profit_pct": 500}

    assert client.put("/api/settings/alerts", json=rules).status_code == 422


def test_connection_test_says_when_nothing_is_listening(client):
    body = {"host": "127.0.0.1", "port": 1, "client_id": 5}

    result = client.post("/api/settings/ibkr/test", json=body).json()

    assert result["ok"] is False
    assert "127.0.0.1:1" in result["message"]
    assert client.get("/api/settings/ibkr").json()["port"] != 1
