"""add stock_transactions table

Revision ID: f2a9d4b6c813
Revises: e5b1c8a73f20
Create Date: 2027-01-02 00:00:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "f2a9d4b6c813"
down_revision: Union[str, Sequence[str], None] = "e5b1c8a73f20"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "stock_transactions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("ticker", sa.String(), nullable=False),
        sa.Column("date", sa.String(), nullable=False),
        sa.Column("side", sa.String(), nullable=False),
        sa.Column("shares", sa.Float(), nullable=False),
        sa.Column("price", sa.Float(), nullable=False),
        sa.Column("fees", sa.Float(), nullable=False),
        sa.Column("note", sa.String(), nullable=False),
        sa.Column("execution_id", sa.String(), nullable=True),
    )
    op.create_index(
        "ix_stock_transactions_execution_id",
        "stock_transactions",
        ["execution_id"],
        unique=True,
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index("ix_stock_transactions_execution_id", "stock_transactions")
    op.drop_table("stock_transactions")
