"""Stamp the D15 backup-compatibility and release verification baseline.

Revision ID: 0014_d15_release
Revises: 0013_secure_exports
Create Date: 2026-08-15
"""

from collections.abc import Sequence

revision: str = "0014_d15_release"
down_revision: str | None = "0013_secure_exports"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # The KDF discriminator and its parameters are authenticated package-header
    # metadata. No database column is required; this revision is a deliberate
    # release boundary for D13 -> D15 and one-level rollback verification.
    pass


def downgrade() -> None:
    pass
