"""IBKR connection settings and closing rules saved from the Settings page.

Non-secret values live in settings.json next to the database. The Flex token can
read account history, so it is kept only in the OS credential store (the macOS
Keychain) and is never written to disk by Folio or returned by the API.
"""

import json
import os
from dataclasses import asdict, dataclass

import keyring
from keyring.errors import KeyringError, PasswordDeleteError
from loguru import logger

from backend import db

_KEYRING_SERVICE = "Folio"
_KEYRING_USER = "ibkr-flex-token"


class SecureStorageError(Exception):
    pass


@dataclass
class IbkrSettings:
    host: str
    port: int
    client_id: int
    flex_query_id: str = ""


@dataclass
class AlertSettings:
    """When an open option is listed under Needs action."""

    early_profit_pct: float = 50  # percent of the latest leg's premium ...
    early_days: int = 14  # ... within this many days of selling it
    profit_pct: float = 80  # percent earned that counts at any age
    review_days: int = 21  # days to expiry; 0 turns the reminder off
    near_expiry_days: int = 7
    low_extrinsic: float = 0.10  # dollars per share


def _defaults() -> IbkrSettings:
    # The environment variables predate the Settings page and still apply until
    # something is saved there.
    return IbkrSettings(
        host=os.environ.get("FOLIO_IBKR_HOST", "127.0.0.1"),
        port=int(os.environ.get("FOLIO_IBKR_PORT", "7496")),
        client_id=int(os.environ.get("FOLIO_IBKR_CLIENT_ID", "17")),
    )


def _path():
    return db.DB_PATH.parent / "settings.json"


def _read() -> dict:
    try:
        saved = json.loads(_path().read_text())
        if isinstance(saved, dict):
            return saved
        logger.warning("settings.json is not a settings file, using defaults")
    except FileNotFoundError:
        pass
    except (OSError, ValueError) as exc:
        logger.warning("Could not read settings.json, using defaults: {}", exc)
    return {}


def _write(changes: dict) -> None:
    path = _path()
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(_read() | changes, indent=2))
    tmp.chmod(0o600)
    tmp.replace(path)


def load_ibkr_settings() -> IbkrSettings:
    values = asdict(_defaults())
    saved = _read()
    values.update({k: saved[k] for k in values if k in saved})
    return IbkrSettings(**values)


def save_ibkr_settings(settings: IbkrSettings) -> None:
    _write(asdict(settings))


def load_alert_settings() -> AlertSettings:
    values = asdict(AlertSettings())
    saved = _read().get("alerts")
    if isinstance(saved, dict):
        values.update({k: saved[k] for k in values if isinstance(saved.get(k), int | float)})
    return AlertSettings(**values)


def save_alert_settings(settings: AlertSettings) -> None:
    _write({"alerts": asdict(settings)})


def load_import_start() -> str:
    """The date the last import read from; empty before the first one."""
    value = _read().get("ibkr_import_from")
    return value if isinstance(value, str) else ""


def save_import_start(value: str) -> None:
    _write({"ibkr_import_from": value})


def get_flex_token() -> str | None:
    try:
        return keyring.get_password(_KEYRING_SERVICE, _KEYRING_USER)
    except KeyringError as exc:
        raise SecureStorageError("Could not read the system keychain") from exc


def set_flex_token(token: str) -> None:
    """Saves the token, or removes it when empty."""
    try:
        if token:
            keyring.set_password(_KEYRING_SERVICE, _KEYRING_USER, token)
        else:
            try:
                keyring.delete_password(_KEYRING_SERVICE, _KEYRING_USER)
            except PasswordDeleteError:
                pass  # nothing was stored
    except KeyringError as exc:
        # No plaintext fallback: better not to save it at all.
        raise SecureStorageError("Could not write to the system keychain") from exc
