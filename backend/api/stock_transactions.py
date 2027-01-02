"""The history of share purchases and sales."""

from fastapi import APIRouter, HTTPException

from backend import db
from backend.models import StockTransaction
from backend.schemas import StockTransactionIn, StockTransactionOut

router = APIRouter(prefix="/api/stock-transactions", tags=["stock transactions"])


def _to_out(row: StockTransaction) -> StockTransactionOut:
    assert row.id is not None
    value = row.shares * row.price
    return StockTransactionOut(
        **row.model_dump(),
        imported=row.execution_id is not None,
        amount=round(value + row.fees if row.side == "buy" else value - row.fees, 2),
    )


@router.get("", response_model=list[StockTransactionOut])
def read_stock_transactions() -> list[StockTransactionOut]:
    return [_to_out(row) for row in db.get_stock_transactions()]


@router.post("", response_model=StockTransactionOut, status_code=201)
def create_stock_transaction(payload: StockTransactionIn) -> StockTransactionOut:
    return _to_out(db.create_stock_transaction(StockTransaction(**payload.model_dump())))


@router.put("/{row_id}", response_model=StockTransactionOut)
def update_stock_transaction(row_id: int, payload: StockTransactionIn) -> StockTransactionOut:
    row = db.update_stock_transaction(row_id, StockTransaction(**payload.model_dump()))
    if row is None:
        raise HTTPException(status_code=404, detail="Entry not found")
    return _to_out(row)


@router.delete("/{row_id}", status_code=204)
def delete_stock_transaction(row_id: int) -> None:
    if not db.delete_stock_transaction(row_id):
        raise HTTPException(status_code=404, detail="Entry not found")
