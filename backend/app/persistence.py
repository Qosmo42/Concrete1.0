"""Tenant-scoped SQLAlchemy models for defensive event storage.

These models define a schema only. They do not create a database connection,
authenticate users, or expose a live ingestion endpoint.
"""
from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    JSON,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy.types import Uuid


class Base(DeclarativeBase):
    pass


class Tenant(Base):
    __tablename__ = "tenants"

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(120), nullable=False, unique=True)


class Sensor(Base):
    __tablename__ = "sensors"
    __table_args__ = (UniqueConstraint("tenant_id", "id", name="uq_sensor_tenant_id"),)

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    tenant_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tenants.id"), nullable=False)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class Asset(Base):
    __tablename__ = "assets"
    __table_args__ = (
        UniqueConstraint("tenant_id", "asset_ref", name="uq_asset_tenant_ref"),
        UniqueConstraint("tenant_id", "id", name="uq_asset_tenant_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    tenant_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tenants.id"), nullable=False)
    asset_ref: Mapped[str] = mapped_column(String(64), nullable=False)
    label: Mapped[str] = mapped_column(String(120), nullable=False)


class SecurityEvent(Base):
    __tablename__ = "security_events"
    __table_args__ = (
        UniqueConstraint("tenant_id", "external_event_id", name="uq_event_tenant_external_id"),
        ForeignKeyConstraint(
            ["tenant_id", "sensor_id"],
            ["sensors.tenant_id", "sensors.id"],
            name="fk_event_sensor_same_tenant",
        ),
        ForeignKeyConstraint(
            ["tenant_id", "asset_ref"],
            ["assets.tenant_id", "assets.asset_ref"],
            name="fk_event_asset_same_tenant",
        ),
        Index("ix_event_tenant_observed", "tenant_id", "observed_at"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    tenant_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tenants.id"), nullable=False)
    sensor_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    asset_ref: Mapped[str] = mapped_column(String(64), nullable=False)
    external_event_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    event_family: Mapped[str] = mapped_column(String(48), nullable=False)
    observed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    change_observed: Mapped[bool] = mapped_column(Boolean, nullable=False)
    trusted_baseline_available: Mapped[bool] = mapped_column(Boolean, nullable=False)


class AuditRecord(Base):
    __tablename__ = "audit_records"
    __table_args__ = (
        ForeignKeyConstraint(
            ["tenant_id", "sensor_id"],
            ["sensors.tenant_id", "sensors.id"],
            name="fk_audit_sensor_same_tenant",
        ),
        ForeignKeyConstraint(
            ["tenant_id", "admin_user_id"],
            ["admin_users.tenant_id", "admin_users.id"],
            name="fk_audit_admin_same_tenant",
        ),
        Index("ix_audit_tenant_created", "tenant_id", "created_at"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    tenant_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tenants.id"), nullable=False)
    sensor_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    admin_user_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    actor_type: Mapped[str] = mapped_column(String(24), nullable=False)
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    target_ref: Mapped[str] = mapped_column(String(96), nullable=False)
    outcome: Mapped[str] = mapped_column(String(24), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    metadata_safe: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)


class SensorCredential(Base):
    """Stores only a salted verifier, never the presented sensor secret."""
    __tablename__ = "sensor_credentials"
    __table_args__ = (
        ForeignKeyConstraint(
            ["tenant_id", "sensor_id"],
            ["sensors.tenant_id", "sensors.id"],
            name="fk_credential_sensor_same_tenant",
        ),
        Index("ix_credential_tenant_sensor_active", "tenant_id", "sensor_id", "active"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    tenant_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tenants.id"), nullable=False)
    sensor_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    secret_salt: Mapped[bytes] = mapped_column(LargeBinary(16), nullable=False)
    secret_hash: Mapped[bytes] = mapped_column(LargeBinary(32), nullable=False)
    hash_iterations: Mapped[int] = mapped_column(Integer, nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)



class SensorAssetGrant(Base):
    """Explicit per-sensor asset scope within one tenant."""
    __tablename__ = "sensor_asset_grants"
    __table_args__ = (
        ForeignKeyConstraint(
            ["tenant_id", "sensor_id"],
            ["sensors.tenant_id", "sensors.id"],
            name="fk_asset_grant_sensor_same_tenant",
        ),
        ForeignKeyConstraint(
            ["tenant_id", "asset_ref"],
            ["assets.tenant_id", "assets.asset_ref"],
            name="fk_asset_grant_asset_same_tenant",
        ),
        UniqueConstraint("tenant_id", "sensor_id", "asset_ref", name="uq_sensor_asset_grant"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    tenant_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tenants.id"), nullable=False)
    sensor_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    asset_ref: Mapped[str] = mapped_column(String(64), nullable=False)


class SensorEventFamilyGrant(Base):
    """Explicit allowlist of event families accepted from one sensor."""
    __tablename__ = "sensor_event_family_grants"
    __table_args__ = (
        ForeignKeyConstraint(
            ["tenant_id", "sensor_id"],
            ["sensors.tenant_id", "sensors.id"],
            name="fk_event_family_grant_sensor_same_tenant",
        ),
        UniqueConstraint("tenant_id", "sensor_id", "event_family", name="uq_sensor_event_family_grant"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    tenant_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tenants.id"), nullable=False)
    sensor_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    event_family: Mapped[str] = mapped_column(String(48), nullable=False)


class AdminUser(Base):
    """Tenant-scoped administrator identity; authentication is provided externally."""
    __tablename__ = "admin_users"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_admin_user_tenant_id"),
        UniqueConstraint("tenant_id", "email_normalized", name="uq_admin_user_tenant_email"),
        UniqueConstraint("tenant_id", "identity_provider", "subject_id", name="uq_admin_external_identity"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    tenant_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tenants.id"), nullable=False)
    email_normalized: Mapped[str] = mapped_column(String(254), nullable=False)
    identity_provider: Mapped[str | None] = mapped_column(String(255), nullable=True)
    subject_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class AdminPermissionGrant(Base):
    """Explicit custom permission grant, always scoped to one tenant administrator."""
    __tablename__ = "admin_permission_grants"
    __table_args__ = (
        ForeignKeyConstraint(
            ["tenant_id", "admin_user_id"],
            ["admin_users.tenant_id", "admin_users.id"],
            name="fk_admin_permission_user_same_tenant",
        ),
        UniqueConstraint(
            "tenant_id", "admin_user_id", "permission",
            name="uq_admin_permission_grant",
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    tenant_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tenants.id"), nullable=False)
    admin_user_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    permission: Mapped[str] = mapped_column(String(64), nullable=False)


class AdminAuthTransaction(Base):
    """Short-lived, one-time OIDC transaction; stores no raw state or nonce."""
    __tablename__ = "admin_auth_transactions"
    __table_args__ = (
        ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"],
            name="fk_admin_auth_transaction_tenant",
        ),
        UniqueConstraint("state_hash", name="uq_admin_auth_transaction_state_hash"),
        Index("ix_admin_auth_transaction_expiry", "expires_at", "consumed_at"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    tenant_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    state_hash: Mapped[bytes] = mapped_column(LargeBinary(32), nullable=False)
    nonce_hash: Mapped[bytes] = mapped_column(LargeBinary(32), nullable=False)
    nonce_ciphertext: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    pkce_challenge: Mapped[str] = mapped_column(String(64), nullable=False)
    pkce_verifier_ciphertext: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    browser_binding_hash: Mapped[bytes | None] = mapped_column(LargeBinary(32), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class AdminSession(Base):
    """Server-side administrator session; stores only a SHA-256 token digest."""
    __tablename__ = "admin_sessions"
    __table_args__ = (
        ForeignKeyConstraint(
            ["tenant_id", "admin_user_id"],
            ["admin_users.tenant_id", "admin_users.id"],
            name="fk_admin_session_user_same_tenant",
        ),
        UniqueConstraint("token_hash", name="uq_admin_session_token_hash"),
        Index("ix_admin_session_tenant_user_active", "tenant_id", "admin_user_id", "revoked_at"),
        Index("ix_admin_session_expiry", "expires_at", "idle_expires_at"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    tenant_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tenants.id"), nullable=False)
    admin_user_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    token_hash: Mapped[bytes] = mapped_column(LargeBinary(32), nullable=False)
    csrf_token_hash: Mapped[bytes | None] = mapped_column(LargeBinary(32), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    idle_expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)



class AIResearchExperiment(Base):
    """Immutable aggregate-only research experiment record."""
    __tablename__ = "ai_research_experiments"
    __table_args__ = (
        UniqueConstraint("experiment_id", name="uq_ai_research_experiment_id"),
        UniqueConstraint("report_sha256", name="uq_ai_research_experiment_digest"),
        Index("ix_ai_research_experiment_created", "created_at"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    experiment_id: Mapped[str] = mapped_column(String(96), nullable=False)
    report_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    report_json: Mapped[str] = mapped_column(Text, nullable=False)
    recorded_by_ref: Mapped[str] = mapped_column(String(120), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)



class AIResearchExperimentAudit(Base):
    """Append-only audit event for aggregate research experiment lifecycle."""
    __tablename__ = "ai_research_experiment_audit"
    __table_args__ = (
        Index("ix_ai_research_experiment_audit_created", "created_at"),
        Index("ix_ai_research_experiment_audit_experiment", "experiment_id", "created_at"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    tenant_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("tenants.id"), nullable=True)
    experiment_id: Mapped[str] = mapped_column(String(96), nullable=False)
    action: Mapped[str] = mapped_column(String(32), nullable=False)
    report_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    actor_ref: Mapped[str] = mapped_column(String(120), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
