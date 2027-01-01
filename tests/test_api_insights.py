from unittest.mock import patch

from tests.test_api_options_trades import valid_trade


def holding(ticker: str, shares: float) -> dict:
    return {"company_name": ticker, "ticker": ticker, "shares_owned": shares, "avg_price": 1.0}


def read_exposure(client, prices: dict, holdings: list[dict], trades: list[dict]) -> dict:
    with patch("backend.api.holdings.fetch_prices", side_effect=lambda t: prices):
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
        prices={"NVDA": 100.0, "AAPL": 50.0},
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
        prices={"NVDA": None},
        holdings=[holding("NVDA", 10)],
        trades=[valid_trade(strike=90)],
    )

    assert body["tickers"][0]["exposure"] is None
    assert body["tickers"][0]["share_of_total"] is None
    assert body["total_exposure"] == 0
    assert body["unpriced_tickers"] == ["NVDA"]
