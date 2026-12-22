"""SQLModel tables. JSON columns are TEXT holding json.dumps output. Timestamps UTC."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlmodel import Field, SQLModel

QUEUED, RUNNING = "queued", "running"
WAITING_APPROVAL, WAITING_HUMAN = "waiting_approval", "waiting_human"
DONE, FAILED, CANCELLED = "done", "failed", "cancelled"
ACTIVE_STATUSES = (QUEUED, RUNNING, WAITING_APPROVAL, WAITING_HUMAN)
NEEDS_YOU_STATUSES = (WAITING_APPROVAL, WAITING_HUMAN)
VERDICTS = ("yes", "no", "unclear")
KINDS = ("verify_provider", "generic", "_approval_demo")
SOURCE_KINDS = ("office_phone", "phcs_line", "phcs_directory", "plan_directory", "npi_registry", "web", "human")
STEP_TYPES = ("thought", "tool_call", "tool_result", "evidence", "handoff", "human_reply", "system")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class HouseholdMember(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    dob: str = ""  # ISO date
    member_id: str = ""
    group_id: str = ""
    phone: str = ""
    auth_letter_path: str = ""
    is_primary: bool = False


class PlanFact(SQLModel, table=True):
    key: str = Field(primary_key=True)
    value: str = ""
    source: str = ""
    verified_at: datetime | None = None
    updated_at: datetime = Field(default_factory=utcnow)


class Task(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    kind: str
    input: str = "{}"
    status: str = QUEUED
    result: str | None = None
    approve_all: bool = False
    run_count: int = 0
    tool_calls: int = 0
    token_in: int = 0
    token_out: int = 0
    pending_tool_use_id: str | None = None
    parent_task_id: int | None = None
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class Step(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    task_id: int = Field(index=True)
    seq: int
    type: str
    payload: str = "{}"
    created_at: datetime = Field(default_factory=utcnow)


class Evidence(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    task_id: int = Field(index=True)
    claim: str
    verdict: str
    source_kind: str
    source_detail: str = ""
    quote: str = ""
    observed_at: str = ""
    created_at: datetime = Field(default_factory=utcnow)


class Approval(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    task_id: int = Field(index=True)
    tool_use_id: str
    action: str
    preview: str = ""
    payload: str = "{}"
    status: str = "pending"  # pending | approved | rejected
    edit_note: str = ""
    decided_at: datetime | None = None
    created_at: datetime = Field(default_factory=utcnow)


class Contact(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    npi: str = ""
    specialty: str = ""
    phone: str = ""
    fax: str = ""
    email: str = ""
    address: str = ""
    notes: str = ""
    last_outcome: str = ""
    updated_at: datetime = Field(default_factory=utcnow)


class Availability(SQLModel, table=True):
    id: int = Field(default=1, primary_key=True)
    state: str = "busy"  # available | busy
    phone: str = ""
    until_ts: datetime | None = None
    updated_at: datetime = Field(default_factory=utcnow)


class Transcript(SQLModel, table=True):
    task_id: int = Field(primary_key=True)
    messages: str = "[]"
    pending_results: str = "[]"
    pending_human: str | None = None
    updated_at: datetime = Field(default_factory=utcnow)


class Upload(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    task_id: int = Field(index=True)
    path: str
    mime: str
    original_name: str
    created_at: datetime = Field(default_factory=utcnow)


class WorkerHeartbeat(SQLModel, table=True):
    id: int = Field(default=1, primary_key=True)
    at: datetime = Field(default_factory=utcnow)
