"""Game content: roles, projects, black swans, surprises and their consequences.

Everything the host may want to tune before a session lives in ``config/game.yaml``
and is validated here, so the rest of the code can trust it.
"""

from collections.abc import Iterable, Mapping

from pydantic import BaseModel, ConfigDict, Field, model_validator

REQUIRED_STAGES = ("roles", "budget", "events", "unpopular", "strategy", "reveal")
METRIC_MIN = 0
METRIC_MAX = 100


class Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


Effects = dict[str, int]


class MetricDef(Frozen):
    id: str
    emoji: str
    title: str
    initial: int = Field(ge=METRIC_MIN, le=METRIC_MAX)
    higher_is_better: bool = True


class RoleCard(Frozen):
    id: str
    number: int
    emoji: str
    title: str
    value: str
    position: str
    hidden_task: str


class HiddenGoal(Frozen):
    id: str
    text: str


class Project(Frozen):
    id: str
    emoji: str
    title: str
    cost: int = Field(gt=0)
    effects: Effects = Field(default_factory=dict)

    @property
    def label(self) -> str:
        return f"{self.emoji} {self.title}"


class Mitigation(Frozen):
    project: str
    effects: Effects
    note: str = ""


class BlackSwan(Frozen):
    id: str
    emoji: str
    title: str
    description: str
    question: str
    effects: Effects = Field(default_factory=dict)
    mitigations: tuple[Mitigation, ...] = ()
    budget_limit: int | None = Field(default=None, ge=0)
    requires_drop: bool = False

    @property
    def label(self) -> str:
        return f"{self.emoji} {self.title}"


class Surprise(Frozen):
    id: str
    emoji: str
    title: str
    text: str
    effects: Effects = Field(default_factory=dict)
    budget_delta: int = 0
    ban_project: str | None = None

    @property
    def label(self) -> str:
        return f"{self.emoji} {self.title}"


class StageInfo(Frozen):
    title: str
    minutes: int = Field(ge=0)
    intro: str


class Sentence(Frozen):
    id: str
    prompt: str
    hint: str


class Voting(Frozen):
    strategy_unanimous: bool = True
    event_unanimous: bool = False
    sentence_unanimous: bool = False


class Timing(Frozen):
    event_minutes: int = Field(default=5, gt=0)
    defense_minutes: int = Field(default=2, gt=0)
    warning_minutes: int = Field(default=1, ge=0)
    extend_minutes: int = Field(default=2, gt=0)


class Limits(Frozen):
    min_players: int = Field(default=2, ge=1)
    max_text_length: int = Field(default=1500, gt=0)


class GameContent(Frozen):
    title: str
    legend: str
    budget: int = Field(gt=0)
    adjustment_step: int = Field(default=5, gt=0)
    metrics: tuple[MetricDef, ...]
    stages: dict[str, StageInfo]
    timing: Timing = Timing()
    voting: Voting = Voting()
    limits: Limits = Limits()
    roles: tuple[RoleCard, ...]
    goals: tuple[HiddenGoal, ...]
    projects: tuple[Project, ...]
    events: tuple[BlackSwan, ...]
    surprises: tuple[Surprise, ...] = ()
    unpopular_examples: tuple[str, ...] = ()
    sentences: tuple[Sentence, ...]
    commitment_prompt: str

    @model_validator(mode="after")
    def _check_references(self) -> "GameContent":
        _ensure_unique("metrics", (m.id for m in self.metrics))
        _ensure_unique("roles", (r.id for r in self.roles))
        _ensure_unique("goals", (g.id for g in self.goals))
        _ensure_unique("projects", (p.id for p in self.projects))
        _ensure_unique("events", (e.id for e in self.events))
        _ensure_unique("surprises", (s.id for s in self.surprises))
        _ensure_unique("sentences", (s.id for s in self.sentences))

        missing = [stage for stage in REQUIRED_STAGES if stage not in self.stages]
        if missing:
            raise ValueError(f"stages: не описаны этапы {missing}")
        if len(self.goals) < len(self.roles):
            raise ValueError("goals: скрытых целей должно быть не меньше, чем ролей")
        if self.limits.min_players > len(self.roles):
            raise ValueError("limits.min_players больше числа ролей")

        metric_ids = {m.id for m in self.metrics}
        project_ids = {p.id for p in self.projects}
        for project in self.projects:
            _ensure_metrics(f"projects.{project.id}", project.effects, metric_ids)
        for event in self.events:
            _ensure_metrics(f"events.{event.id}", event.effects, metric_ids)
            for mitigation in event.mitigations:
                if mitigation.project not in project_ids:
                    raise ValueError(f"events.{event.id}: неизвестный проект {mitigation.project}")
                _ensure_metrics(f"events.{event.id}.mitigations", mitigation.effects, metric_ids)
        for surprise in self.surprises:
            _ensure_metrics(f"surprises.{surprise.id}", surprise.effects, metric_ids)
            if surprise.ban_project and surprise.ban_project not in project_ids:
                raise ValueError(f"surprises.{surprise.id}: неизвестный проект {surprise.ban_project}")
        return self

    def project(self, project_id: str) -> Project:
        return _find(self.projects, project_id)

    def metric(self, metric_id: str) -> MetricDef:
        return _find(self.metrics, metric_id)

    def role(self, role_id: str) -> RoleCard:
        return _find(self.roles, role_id)

    def goal(self, goal_id: str) -> HiddenGoal:
        return _find(self.goals, goal_id)

    def event(self, event_id: str) -> BlackSwan:
        return _find(self.events, event_id)

    def surprise(self, surprise_id: str) -> Surprise:
        return _find(self.surprises, surprise_id)

    def sentence(self, sentence_id: str) -> Sentence:
        return _find(self.sentences, sentence_id)


def _find[T: BaseModel](items: Iterable[T], item_id: str) -> T:
    for item in items:
        if item.id == item_id:
            return item
    raise KeyError(item_id)


def _ensure_unique(section: str, ids: Iterable[str]) -> None:
    seen: set[str] = set()
    for item_id in ids:
        if item_id in seen:
            raise ValueError(f"{section}: повторяется id {item_id!r}")
        seen.add(item_id)


def _ensure_metrics(where: str, effects: Mapping[str, int], metric_ids: set[str]) -> None:
    unknown = set(effects) - metric_ids
    if unknown:
        raise ValueError(f"{where}: неизвестные показатели {sorted(unknown)}")
