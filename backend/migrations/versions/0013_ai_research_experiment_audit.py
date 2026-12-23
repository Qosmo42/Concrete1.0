"""Create append-only audit events for research experiment records."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0013_ai_research_experiment_audit"
down_revision: Union[str, None] = "0012_ai_research_experiments"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "ai_research_experiment_audit",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("experiment_id", sa.String(length=96), nullable=False),
        sa.Column("action", sa.String(length=32), nullable=False),
        sa.Column("report_sha256", sa.String(length=64), nullable=False),
        sa.Column("actor_ref", sa.String(length=120), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "action IN ('created')",
            name="ck_ai_research_experiment_audit_action",
        ),
        sa.CheckConstraint(
            "length(report_sha256) = 64",
            name="ck_ai_research_experiment_audit_digest_length",
        ),
    )
    op.create_index(
        "ix_ai_research_experiment_audit_created",
        "ai_research_experiment_audit",
        ["created_at"],
    )
    op.create_index(
        "ix_ai_research_experiment_audit_experiment",
        "ai_research_experiment_audit",
        ["experiment_id", "created_at"],
    )

    dialect = op.get_bind().dialect.name
    if dialect == "postgresql":
        op.execute("""
            CREATE FUNCTION prevent_ai_research_experiment_audit_mutation()
            RETURNS trigger AS $$
            BEGIN
                RAISE EXCEPTION 'AI research experiment audit is append-only';
            END;
            $$ LANGUAGE plpgsql;
        """)
        op.execute("""
            CREATE TRIGGER trg_ai_research_experiment_audit_immutable
            BEFORE UPDATE OR DELETE ON ai_research_experiment_audit
            FOR EACH ROW EXECUTE FUNCTION prevent_ai_research_experiment_audit_mutation();
        """)
    elif dialect == "sqlite":
        op.execute("""
            CREATE TRIGGER trg_ai_research_experiment_audit_no_update
            BEFORE UPDATE ON ai_research_experiment_audit
            BEGIN
                SELECT RAISE(ABORT, 'AI research experiment audit is append-only');
            END;
        """)
        op.execute("""
            CREATE TRIGGER trg_ai_research_experiment_audit_no_delete
            BEFORE DELETE ON ai_research_experiment_audit
            BEGIN
                SELECT RAISE(ABORT, 'AI research experiment audit is append-only');
            END;
        """)
    else:
        raise RuntimeError("research audit migration supports PostgreSQL and SQLite")


def downgrade() -> None:
    dialect = op.get_bind().dialect.name
    if dialect == "postgresql":
        op.execute(
            "DROP TRIGGER IF EXISTS trg_ai_research_experiment_audit_immutable "
            "ON ai_research_experiment_audit"
        )
        op.execute(
            "DROP FUNCTION IF EXISTS prevent_ai_research_experiment_audit_mutation()"
        )
    elif dialect == "sqlite":
        op.execute("DROP TRIGGER IF EXISTS trg_ai_research_experiment_audit_no_update")
        op.execute("DROP TRIGGER IF EXISTS trg_ai_research_experiment_audit_no_delete")
    op.drop_index(
        "ix_ai_research_experiment_audit_experiment",
        table_name="ai_research_experiment_audit",
    )
    op.drop_index(
        "ix_ai_research_experiment_audit_created",
        table_name="ai_research_experiment_audit",
    )
    op.drop_table("ai_research_experiment_audit")
