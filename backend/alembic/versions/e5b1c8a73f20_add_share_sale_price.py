"""add share_sale_price to option_trades

Revision ID: e5b1c8a73f20
Revises: d4a8f2c61b37
Create Date: 2027-01-01 00:00:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "e5b1c8a73f20"
down_revision: Union[str, Sequence[str], None] = "d4a8f2c61b37"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table("option_trades") as batch_op:
        batch_op.add_column(sa.Column("share_sale_price", sa.Float(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table("option_trades") as batch_op:
        batch_op.drop_column("share_sale_price")
