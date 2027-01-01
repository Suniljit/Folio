from unittest.mock import patch

import pytest

from backend import companies


@pytest.fixture(autouse=True)
def empty_cache():
    companies._cache.clear()
    companies._missed.clear()


def test_returns_industry_and_description_and_caches_them(client):
    info = {"industry": "Consumer Electronics", "longBusinessSummary": "Apple makes phones."}
    with patch("backend.companies.yf.Ticker") as ticker:
        ticker.return_value.info = info
        first = client.get("/api/companies/AAPL")
        second = client.get("/api/companies/AAPL")

    assert first.json() == {
        "industry": "Consumer Electronics",
        "description": "Apple makes phones.",
    }
    assert second.json() == first.json()
    assert ticker.call_count == 1


def test_uses_the_category_for_a_fund(client):
    info = {"category": "Large Blend", "longBusinessSummary": "An index fund."}
    with patch("backend.companies.yf.Ticker") as ticker:
        ticker.return_value.info = info
        assert client.get("/api/companies/SPY").json()["industry"] == "Large Blend"


def test_failed_lookup_is_empty_and_retried_later(client):
    with patch("backend.companies.yf.Ticker", side_effect=RuntimeError("offline")) as ticker:
        assert client.get("/api/companies/AAPL").json() == {"industry": "", "description": ""}
        client.get("/api/companies/AAPL")
        assert ticker.call_count == 1

        companies._missed["AAPL"] -= companies._RETRY_AFTER
        client.get("/api/companies/AAPL")
        assert ticker.call_count == 2


def test_rejects_a_bad_ticker(client):
    assert client.get("/api/companies/not-a-ticker").status_code == 422
