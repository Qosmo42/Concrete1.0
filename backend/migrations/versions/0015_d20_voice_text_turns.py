"""Add protected text-answer checkpoints for D20 voice turns.

Revision ID: 0015_d20_voice_text_turns
Revises: 0014_d15_release
Create Date: 2026-08-21
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0015_d20_voice_text_turns"
down_revision: str | None = "0014_d15_release"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("voice_qa_turns") as batch:
        batch.add_column(sa.Column("answer_text_ref", sa.String(length=1024), nullable=True))
        batch.add_column(
            sa.Column(
                "no_reliable_knowledge",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )


def downgrade() -> None:
    with op.batch_alter_table("voice_qa_turns") as batch:
        batch.drop_column("no_reliable_knowledge")
        batch.drop_column("answer_text_ref")
