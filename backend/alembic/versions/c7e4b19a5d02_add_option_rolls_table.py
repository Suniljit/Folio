"""add option_rolls table

Revision ID: c7e4b19a5d02
Revises: a1f3c9d2b7e4
Create Date: 2027-01-01 00:00:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c7e4b19a5d02"
down_revision: Union[str, Sequence[str], None] = "a1f3c9d2b7e4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "option_rolls",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("trade_id", sa.Integer(), nullable=False),
        sa.Column("roll_date", sa.Text(), nullable=False),
        sa.Column("assigned", sa.Boolean(), nullable=False),
        sa.Column("contracts", sa.Float(), nullable=False),
        sa.Column("old_strike", sa.Float(), nullable=False),
        sa.Column("old_expiration", sa.Text(), nullable=False),
        sa.Column("old_premium", sa.Float(), nullable=False),
        sa.Column("buyback_price", sa.Float(), nullable=True),
        sa.Column("share_sale_price", sa.Float(), nullable=True),
        sa.Column("new_strike", sa.Float(), nullable=False),
        sa.Column("new_expiration", sa.Text(), nullable=False),
        sa.Column("new_premium", sa.Float(), nullable=False),
        sa.Column("fees", sa.Float(), nullable=False),
    )
    op.create_index("ix_option_rolls_trade_id", "option_rolls", ["trade_id"])


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index("ix_option_rolls_trade_id", "option_rolls")
    op.drop_table("option_rolls")
