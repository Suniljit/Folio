import asyncio
from datetime import date
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from backend import ibkr_flex

TOKEN = "topsecret"


def reply(status, **fields):
    inner = "".join(f"<{k}>{v}</{k}>" for k, v in fields.items())
    return f"<FlexStatementResponse><Status>{status}</Status>{inner}</FlexStatementResponse>"


def fetch(*responses):
    queue = list(responses)
    seen = []

    def handler(request):
        seen.append(request)
        return httpx.Response(200, text=queue.pop(0))

    real = httpx.AsyncClient

    def client(**kwargs):
        return real(transport=httpx.MockTransport(handler), **kwargs)

    with (
        patch.object(ibkr_flex.httpx, "AsyncClient", client),
        patch.object(ibkr_flex.asyncio, "sleep", new=AsyncMock()),
    ):
        result = asyncio.run(
            ibkr_flex.fetch_statement(TOKEN, "42", date(2026, 1, 1), date(2026, 2, 1))
        )
    return result, seen


def test_waits_for_the_statement_to_be_ready():
    result, seen = fetch(
        reply("Success", ReferenceCode="7"),
        reply("Warn", ErrorCode="1019"),
        "<FlexQueryResponse><Trades /></FlexQueryResponse>",
    )

    assert result == ibkr_flex.Statement([], None)
    assert [r.url.path.rsplit("/", 1)[1] for r in seen] == [
        "SendRequest",
        "GetStatement",
        "GetStatement",
    ]
    assert dict(seen[0].url.params) == {
        "t": TOKEN,
        "q": "42",
        "v": "3",
        "fd": "20260101",
        "td": "20260201",
    }


def test_bad_token_is_explained_without_echoing_it():
    with pytest.raises(ibkr_flex.FlexError, match="invalid") as error:
        fetch(reply("Fail", ErrorCode="1015"))

    assert TOKEN not in str(error.value)
