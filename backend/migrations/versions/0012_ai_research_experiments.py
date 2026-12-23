"""Create append-only storage for aggregate AI research experiment reports."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0012_ai_research_experiments"
down_revision: Union[str, None] = "0011_oidc_nonce_ciphertext"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "ai_research_experiments",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("experiment_id", sa.String(length=96), nullable=False),
        sa.Column("report_sha256", sa.String(length=64), nullable=False),
        sa.Column("report_json", sa.Text(), nullable=False),
        sa.Column("recorded_by_ref", sa.String(length=120), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("experiment_id", name="uq_ai_research_experiment_id"),
        sa.UniqueConstraint("report_sha256", name="uq_ai_research_experiment_digest"),
    )
    op.create_index(
        "ix_ai_research_experiment_created",
        "ai_research_experiments",
        ["created_at"],
    )

    dialect = op.get_bind().dialect.name
    if dialect == "postgresql":
        op.execute("""
            CREATE FUNCTION prevent_ai_research_experiment_mutation()
            RETURNS trigger AS $$
            BEGIN
                RAISE EXCEPTION 'AI research experiment records are append-only';
            END;
            $$ LANGUAGE plpgsql;
        """)
        op.execute("""
            CREATE TRIGGER trg_ai_research_experiments_immutable
            BEFORE UPDATE OR DELETE ON ai_research_experiments
            FOR EACH ROW EXECUTE FUNCTION prevent_ai_research_experiment_mutation();
        """)
    elif dialect == "sqlite":
        op.execute("""
            CREATE TRIGGER trg_ai_research_experiments_no_update
            BEFORE UPDATE ON ai_research_experiments
            BEGIN
                SELECT RAISE(ABORT, 'AI research experiment records are append-only');
            END;
        """)
        op.execute("""
            CREATE TRIGGER trg_ai_research_experiments_no_delete
            BEFORE DELETE ON ai_research_experiments
            BEGIN
                SELECT RAISE(ABORT, 'AI research experiment records are append-only');
            END;
        """)
    else:
        raise RuntimeError("append-only experiment migration supports PostgreSQL and SQLite")


def downgrade() -> None:
    dialect = op.get_bind().dialect.name
    if dialect == "postgresql":
        op.execute(
            "DROP TRIGGER IF EXISTS trg_ai_research_experiments_immutable "
            "ON ai_research_experiments"
        )
        op.execute("DROP FUNCTION IF EXISTS prevent_ai_research_experiment_mutation()")
    elif dialect == "sqlite":
        op.execute("DROP TRIGGER IF EXISTS trg_ai_research_experiments_no_update")
        op.execute("DROP TRIGGER IF EXISTS trg_ai_research_experiments_no_delete")
    op.drop_index(
        "ix_ai_research_experiment_created",
        table_name="ai_research_experiments",
    )
    op.drop_table("ai_research_experiments")
