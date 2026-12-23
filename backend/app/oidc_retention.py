"""Bounded retention cleanup for one-time administrator OIDC transactions.

This service only removes expired/consumed transaction metadata. It never
handles authorization codes, tokens, PKCE verifiers, or browser sessions.
The caller owns commit/rollback and should schedule this as maintenance work.
"""
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .persistence import AdminAuthTransaction


def purge_oidc_transactions(
    session: Session,
    *,
    now: datetime | None = None,
    retention: timedelta = timedelta(days=1),
    batch_size: int = 500,
) -> int:
    """Delete a bounded batch of transactions past expiry/consumption retention."""
    if retention < timedelta(0) or retention > timedelta(days=30):
        raise ValueError("OIDC transaction retention must be between 0 and 30 days.")
    if (
        isinstance(batch_size, bool)
        or not isinstance(batch_size, int)
        or not 1 <= batch_size <= 5000
    ):
        raise ValueError("Batch size must be between 1 and 5000.")

    current = now or datetime.now(timezone.utc)
    if current.tzinfo is None:
        raise ValueError("Current time must be timezone-aware.")
    cutoff = current.astimezone(timezone.utc) - retention

    eligible_ids = session.scalars(
        select(AdminAuthTransaction.id)
        .where(
            AdminAuthTransaction.expires_at < cutoff,
        )
        .order_by(AdminAuthTransaction.expires_at.asc(), AdminAuthTransaction.id.asc())
        .limit(batch_size)
    ).all()
    if not eligible_ids:
        return 0

    result = session.execute(
        delete(AdminAuthTransaction).where(
            AdminAuthTransaction.id.in_(eligible_ids),
            AdminAuthTransaction.expires_at < cutoff,
        )
    )
    session.flush()
    return max(result.rowcount or 0, 0)
