"""Optional full-outfit photo.

Revision ID: 046
Revises: 045
"""

import sqlalchemy as sa

from alembic import op

revision = "046"
down_revision = "045"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "wardrobe_outfits",
        sa.Column(
            "photo_file_id",
            sa.UUID(as_uuid=False),
            sa.ForeignKey("files.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )


def downgrade() -> None:
    op.drop_column("wardrobe_outfits", "photo_file_id")
