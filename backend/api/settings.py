from dataclasses import asdict

from fastapi import APIRouter, HTTPException

from backend import ibkr_client, settings
from backend.api import options_trades
from backend.schemas import (
    AlertSettingsIn,
    IbkrSettingsIn,
    IbkrSettingsOut,
    IbkrTestIn,
    IbkrTestOut,
)

router = APIRouter(prefix="/api/settings", tags=["settings"])


def _to_out() -> IbkrSettingsOut:
    current = settings.load_ibkr_settings()
    secure_storage = True
    has_token = False
    try:
        has_token = bool(settings.get_flex_token())
    except settings.SecureStorageError:
        secure_storage = False
    return IbkrSettingsOut(
        host=current.host,
        port=current.port,
        client_id=current.client_id,
        flex_query_id=current.flex_query_id,
        has_flex_token=has_token,
        secure_storage=secure_storage,
    )


@router.get("/ibkr", response_model=IbkrSettingsOut)
def read_ibkr_settings() -> IbkrSettingsOut:
    return _to_out()


@router.put("/ibkr", response_model=IbkrSettingsOut)
async def update_ibkr_settings(payload: IbkrSettingsIn) -> IbkrSettingsOut:
    # The token first: if the keychain refuses it, nothing else changes either.
    if payload.flex_token is not None:
        try:
            settings.set_flex_token(payload.flex_token.get_secret_value())
        except settings.SecureStorageError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
    settings.save_ibkr_settings(
        settings.IbkrSettings(
            host=payload.host,
            port=payload.port,
            client_id=payload.client_id,
            flex_query_id=payload.flex_query_id,
        )
    )
    # Reconnect with the new values on the next price request.
    ibkr_client.disconnect()
    options_trades._price_cache.clear()
    return _to_out()


@router.post("/ibkr/test", response_model=IbkrTestOut)
async def check_ibkr_connection(payload: IbkrTestIn) -> IbkrTestOut:
    """Tries the values in the form, saved or not. Nothing is stored."""
    ok, message = await ibkr_client.check_connection(payload.host, payload.port, payload.client_id)
    return IbkrTestOut(ok=ok, message=message)


@router.get("/alerts", response_model=AlertSettingsIn)
def read_alert_settings() -> AlertSettingsIn:
    return AlertSettingsIn(**asdict(settings.load_alert_settings()))


@router.put("/alerts", response_model=AlertSettingsIn)
def update_alert_settings(payload: AlertSettingsIn) -> AlertSettingsIn:
    settings.save_alert_settings(settings.AlertSettings(**payload.model_dump()))
    return payload
