"""Typed rows at the SQLite boundary."""

from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

TrustLevel = Literal["vip", "normal", "restricted"]
Direction = Literal["inbound", "outbound"]
ScopeType = Literal["global", "app", "contact"]
PolicyMode = Literal["observe_only", "draft_approval", "autonomous"]
ApprovalKind = Literal["draft_reply", "safety_gate", "external_action"]
ApprovalStatus = Literal["pending", "approved", "rejected", "executed"]
RunSource = Literal["cli", "web", "mcp", "watch"]
RunStatus = Literal[
    "queued", "running", "paused", "awaiting_human", "completed", "failed", "cancelled"
]


class Row(BaseModel):
    model_config = ConfigDict(
        strict=True,
        extra="forbid",
        frozen=True,
        allow_inf_nan=False,
        hide_input_in_errors=True,
    )


class Contact(Row):
    id: int
    platform: str
    handle: str
    display_name: str
    notes: str
    style_hint: str
    trust_level: TrustLevel
    updated_at: int


class ConversationMessage(Row):
    id: int
    platform: str
    conversation_key: str
    sender: str
    direction: Direction
    body: str
    timestamp_ms: int


class Landmark(Row):
    id: int
    package_name: str
    name: str
    deep_link: str
    hint: str
    updated_at: int


class Policy(Row):
    id: int
    scope_type: ScopeType
    scope_key: str
    mode: PolicyMode
    min_reply_delay_s: float = Field(ge=0)
    max_reply_delay_s: float = Field(ge=0)
    instructions: str
    updated_at: int

    @model_validator(mode="after")
    def check_policy(self) -> Self:
        if self.min_reply_delay_s > self.max_reply_delay_s:
            raise ValueError("min_reply_delay_s must not exceed max_reply_delay_s")
        if self.scope_type == "global" and self.scope_key != "*":
            raise ValueError("global policy requires scope_key '*'")
        if self.scope_type == "app" and self.scope_key in {"", "*"}:
            raise ValueError("app policy requires a package name")
        if self.scope_type == "contact":
            package, _, handle = self.scope_key.partition(":")
            if not package or not handle:
                raise ValueError("contact policy requires package_name:handle")
        return self


class Approval(Row):
    id: str
    run_id: str
    kind: ApprovalKind
    status: ApprovalStatus
    platform: str
    conversation_key: str
    title: str
    proposed_action_json: str
    reason: str
    created_at: int
    resolved_at: int | None


class TaskRun(Row):
    id: str
    source: RunSource
    goal: str
    status: RunStatus
    final_summary: str
    steps_count: int
    started_at: int
    finished_at: int | None


class TaskStep(Row):
    id: int
    run_id: str
    step_no: int
    tree_hash: str
    reasoning: str
    tool_calls_json: str
    tool_results_json: str
    created_at: int
