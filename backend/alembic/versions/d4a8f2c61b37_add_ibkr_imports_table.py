"""add ibkr_imports table

Revision ID: d4a8f2c61b37
Revises: c7e4b19a5d02
Create Date: 2027-01-01 00:00:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "d4a8f2c61b37"
down_revision: Union[str, Sequence[str], None] = "c7e4b19a5d02"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "ibkr_imports",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("trade_id", sa.Integer(), nullable=False),
        sa.Column("execution_id", sa.Text(), nullable=False),
    )
    op.create_index("ix_ibkr_imports_trade_id", "ibkr_imports", ["trade_id"])


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index("ix_ibkr_imports_trade_id", "ibkr_imports")
    op.drop_table("ibkr_imports")
