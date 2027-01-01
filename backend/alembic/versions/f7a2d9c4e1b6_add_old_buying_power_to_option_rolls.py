"""add old_buying_power to option_rolls

Revision ID: f7a2d9c4e1b6
Revises: e5b1c8a73f20
Create Date: 2027-01-01 00:00:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "f7a2d9c4e1b6"
down_revision: Union[str, Sequence[str], None] = "e5b1c8a73f20"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table("option_rolls") as batch_op:
        batch_op.add_column(sa.Column("old_buying_power", sa.Float(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table("option_rolls") as batch_op:
        batch_op.drop_column("old_buying_power")
