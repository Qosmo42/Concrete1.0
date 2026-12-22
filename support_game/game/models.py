"""Immutable game state.

Every engine function takes a ``GameState`` and returns a new one; nothing is mutated in place.
"""

from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field


class Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class GameError(Exception):
    """A rule violation that should be shown to the user as is."""


class Stage(StrEnum):
    ROLES = "roles"
    BUDGET = "budget"
    EVENTS = "events"
    UNPOPULAR = "unpopular"
    STRATEGY = "strategy"
    REVEAL = "reveal"
    FINISHED = "finished"


STAGE_ORDER: tuple[Stage, ...] = tuple(Stage)


class Participant(Frozen):
    user_id: int
    username: str = ""
    name: str
    position: str = ""


class Player(Participant):
    role_id: str
    goal_id: str
    veto_used: bool = False
    card_seen: bool = False


class MetricChange(Frozen):
    reason: str
    deltas: dict[str, int]


class BudgetProposal(Frozen):
    user_id: int
    project_ids: tuple[str, ...]
    argument: str = ""


class VoteKind(StrEnum):
    STRATEGY = "strategy"
    EVENT = "event"
    SENTENCE = "sentence"


class Ballot(StrEnum):
    YES = "yes"
    NO = "no"


class VoteStatus(StrEnum):
    ADOPTED = "adopted"
    REJECTED = "rejected"
    VETOED = "vetoed"
    CANCELLED = "cancelled"


class Vote(Frozen):
    id: int
    kind: VoteKind
    unanimous: bool
    target: str = ""
    project_ids: tuple[str, ...] = ()
    texts: tuple[str, ...] = ()
    ballots: dict[int, Ballot] = Field(default_factory=dict)

    def count(self, ballot: Ballot) -> int:
        return sum(1 for value in self.ballots.values() if value is ballot)


class VoteResult(Frozen):
    vote: Vote
    status: VoteStatus
    vetoed_by: int | None = None
    alternative: str = ""


class EventProposal(Frozen):
    user_id: int
    operational: str
    long_term: str


class EventDecision(Frozen):
    operational: str
    long_term: str


class EventRecord(Frozen):
    event_id: str
    proposals: tuple[EventProposal, ...] = ()
    decision: EventDecision | None = None
    drop_done: bool = False


class SurpriseRecord(Frozen):
    title: str
    text: str
    stage: Stage


class Question(Frozen):
    user_id: int
    text: str


class UnpopularEntry(Frozen):
    user_id: int
    text: str
    questions: tuple[Question, ...] = ()
    spoken: bool = False


class UserText(Frozen):
    user_id: int
    text: str


class SentenceProposal(Frozen):
    user_id: int
    sentence_id: str
    text: str


class AdoptedSentence(Frozen):
    sentence_id: str
    text: str


class Timer(Frozen):
    id: int
    label: str
    deadline: datetime
    warning_sent: bool = False


class GameState(Frozen):
    id: int = 0
    stage: Stage = Stage.ROLES
    players: tuple[Player, ...]
    budget_limit: int
    strategy: tuple[str, ...] = ()
    strategy_adopted: bool = False
    banned_projects: tuple[str, ...] = ()
    budget_proposals: tuple[BudgetProposal, ...] = ()
    metric_log: tuple[MetricChange, ...] = ()
    events: tuple[EventRecord, ...] = ()
    surprises: tuple[SurpriseRecord, ...] = ()
    vote: Vote | None = None
    vote_history: tuple[VoteResult, ...] = ()
    next_vote_id: int = 1
    unpopular: tuple[UnpopularEntry, ...] = ()
    speaker_id: int | None = None
    sentence_proposals: tuple[SentenceProposal, ...] = ()
    sentences: tuple[AdoptedSentence, ...] = ()
    commitments: tuple[UserText, ...] = ()
    reflections: tuple[UserText, ...] = ()
    timer: Timer | None = None
    next_timer_id: int = 1
    started_at: datetime
    finished_at: datetime | None = None

    @property
    def is_finished(self) -> bool:
        return self.stage is Stage.FINISHED

    @property
    def player_ids(self) -> tuple[int, ...]:
        return tuple(player.user_id for player in self.players)

    @property
    def current_event(self) -> EventRecord | None:
        return self.events[-1] if self.events else None

    def player(self, user_id: int) -> Player | None:
        for player in self.players:
            if player.user_id == user_id:
                return player
        return None

    def require_player(self, user_id: int) -> Player:
        player = self.player(user_id)
        if player is None:
            raise GameError("Вы не участвуете в текущей игре.")
        return player

    def sentence_text(self, sentence_id: str) -> str | None:
        for sentence in self.sentences:
            if sentence.sentence_id == sentence_id:
                return sentence.text
        return None


def text_of(items: tuple[UserText, ...], user_id: int) -> str | None:
    for item in items:
        if item.user_id == user_id:
            return item.text
    return None
