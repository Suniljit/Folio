from unittest.mock import patch

from backend.companies import Company
from backend.prices import Quote
from tests.test_api_options_trades import valid_trade


def holding(ticker: str, shares: float) -> dict:
    return {"company_name": ticker, "ticker": ticker, "shares_owned": shares, "avg_price": 1.0}


def read_exposure(client, prices: dict, holdings: list[dict], trades: list[dict]) -> dict:
    with patch("backend.api.holdings.fetch_quotes", side_effect=lambda t: prices):
        for h in holdings:
            assert client.post("/api/holdings", json=h).status_code == 201
        with patch("backend.api.options_trades.fetch_option_quote", return_value=None):
            for t in trades:
                assert client.post("/api/options-trades", json=t).status_code == 201
        return client.get("/api/insights/exposure").json()


def test_exposure_empty(client):
    body = client.get("/api/insights/exposure").json()

    assert body["tickers"] == []
    assert body["total_exposure"] == 0


def test_exposure_combines_shares_and_open_short_puts(client):
    body = read_exposure(
        client,
        prices={"NVDA": Quote(100.0), "AAPL": Quote(50.0)},
        holdings=[holding("NVDA", 10), holding("AAPL", 20)],
        trades=[
            valid_trade(strike=90, contracts=2, buying_power=4000),
            # Calls, long puts and finished trades add no exposure.
            valid_trade(option_type="call", buying_power=500),
            valid_trade(direction="long", buying_power=600),
            valid_trade(status="expired", buying_power=700),
        ],
    )

    nvda, aapl = body["tickers"]
    assert nvda["ticker"] == "NVDA"
    assert nvda["shares_value"] == 1000
    assert nvda["put_obligation"] == 18000
    assert nvda["buying_power"] == 5100
    assert nvda["exposure"] == 19000
    assert nvda["share_of_total"] == 0.95
    assert aapl["exposure"] == 1000
    assert body["total_exposure"] == 20000


def test_exposure_leaves_out_unpriced_shares(client):
    body = read_exposure(
        client,
        prices={"NVDA": Quote(None)},
        holdings=[holding("NVDA", 10)],
        trades=[valid_trade(strike=90)],
    )

    assert body["tickers"][0]["exposure"] is None
    assert body["tickers"][0]["share_of_total"] is None
    assert body["total_exposure"] == 0
    assert body["unpriced_tickers"] == ["NVDA"]


def test_exposure_by_industry_adds_tickers_together(client):
    industries = {"NVDA": "Semiconductors", "AMD": "Semiconductors", "AAPL": "Hardware"}
    read_exposure(
        client,
        prices={"NVDA": Quote(100.0), "AAPL": Quote(50.0), "ZZZ": Quote()},
        holdings=[holding("NVDA", 10), holding("AAPL", 20), holding("ZZZ", 5)],
        trades=[
            valid_trade(ticker="AMD", strike=90, contracts=1),
            # A call adds no exposure, so its industry is not listed.
            valid_trade(ticker="KO", option_type="call"),
        ],
    )
    with (
        patch("backend.api.holdings.fetch_quotes", side_effect=AssertionError),
        patch(
            "backend.api.insights.get_company",
            side_effect=lambda t: Company(industry=industries.get(t, "")),
        ),
    ):
        rows = client.get("/api/insights/industries").json()["industries"]

    assert [(r["industry"], r["tickers"], r["exposure"]) for r in rows] == [
        ("Semiconductors", ["AMD", "NVDA"], 10000),
        ("Hardware", ["AAPL"], 1000),
        ("", ["ZZZ"], None),
    ]
    assert rows[0]["share_of_total"] == 10000 / 11000
