"""IBKR connection settings saved from the Settings page.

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


def load_ibkr_settings() -> IbkrSettings:
    values = asdict(_defaults())
    try:
        saved = json.loads(_path().read_text())
        values.update({k: saved[k] for k in values if k in saved})
    except FileNotFoundError:
        pass
    except (OSError, ValueError, TypeError) as exc:
        logger.warning("Could not read settings.json, using defaults: {}", exc)
    return IbkrSettings(**values)


def save_ibkr_settings(settings: IbkrSettings) -> None:
    path = _path()
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(asdict(settings), indent=2))
    tmp.chmod(0o600)
    tmp.replace(path)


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
