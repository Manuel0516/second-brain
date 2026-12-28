"""Where the user was on a diary day, for its weather.

Revision ID: 045
Revises: 044
"""

import sqlalchemy as sa

from alembic import op

revision = "045"
down_revision = "044"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("diary_entries", sa.Column("place", sa.String(200), nullable=True))


def downgrade() -> None:
    op.drop_column("diary_entries", "place")
