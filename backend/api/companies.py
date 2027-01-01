from typing import Annotated

from fastapi import APIRouter, Path

from backend.companies import get_company
from backend.schemas import TICKER_PATTERN, CompanyOut

router = APIRouter(prefix="/api/companies", tags=["companies"])


@router.get("/{ticker}", response_model=CompanyOut)
def read_company(ticker: Annotated[str, Path(pattern=TICKER_PATTERN)]) -> CompanyOut:
    company = get_company(ticker)
    return CompanyOut(industry=company.industry, description=company.description)
