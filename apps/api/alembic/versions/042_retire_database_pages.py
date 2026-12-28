"""Turn database pages into folders so their child notes stay reachable.

The database_properties and database_views tables are deliberately left alone:
nothing reads them any more, but dropping them would be irreversible.

Revision ID: 042
Revises: 041
"""

from alembic import op

revision = "042"
down_revision = "041"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("UPDATE pages SET type = 'folder' WHERE type = 'database'")


def downgrade() -> None:
    # Only former database pages own a schema or view row.
    op.execute(
        "UPDATE pages SET type = 'database' WHERE type = 'folder' AND ("
        "id IN (SELECT page_id FROM database_properties) "
        "OR id IN (SELECT page_id FROM database_views))"
    )
