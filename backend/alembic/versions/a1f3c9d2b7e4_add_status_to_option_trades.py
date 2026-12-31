"""add status, close_date and close_price to option_trades

Revision ID: a1f3c9d2b7e4
Revises: 541d011acc68
Create Date: 2026-12-31 00:00:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "a1f3c9d2b7e4"
down_revision: Union[str, Sequence[str], None] = "541d011acc68"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table("option_trades") as batch_op:
        batch_op.add_column(sa.Column("status", sa.Text(), nullable=False, server_default="open"))
        batch_op.add_column(sa.Column("close_date", sa.Text(), nullable=False, server_default=""))
        batch_op.add_column(sa.Column("close_price", sa.Float(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table("option_trades") as batch_op:
        batch_op.drop_column("close_price")
        batch_op.drop_column("close_date")
        batch_op.drop_column("status")
