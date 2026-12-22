"""Store the verified WAV duration exposed by meeting detail.

Revision ID: 0007_audio_duration_meeting_list
Revises: 0006_knowledge_objects
Create Date: 2026-08-08
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007_audio_duration_meeting_list"
down_revision: str | None = "0006_knowledge_objects"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "audio_files",
        sa.Column("duration_ms", sa.BigInteger(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("audio_files", "duration_ms")
