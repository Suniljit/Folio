"""add notes and entry_delta to option_trades

Revision ID: f2d6a9b4c831
Revises: e5b1c8a73f20
Create Date: 2027-01-02 00:00:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "f2d6a9b4c831"
down_revision: Union[str, Sequence[str], None] = "e5b1c8a73f20"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table("option_trades") as batch_op:
        batch_op.add_column(sa.Column("notes", sa.String(), nullable=False, server_default=""))
        batch_op.add_column(sa.Column("entry_delta", sa.Float(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table("option_trades") as batch_op:
        batch_op.drop_column("entry_delta")
        batch_op.drop_column("notes")
