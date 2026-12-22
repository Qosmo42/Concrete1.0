"""Stage 3 black swans plus host interventions (surprises and manual metric adjustments)."""

from datetime import datetime

from support_game.content.models import BlackSwan, GameContent
from support_game.game._util import clean_text, require_no_vote, require_stage, upsert
from support_game.game.budget import ban_project, require_drop_resolved
from support_game.game.lifecycle import start_timer
from support_game.game.metrics import log_change
from support_game.game.models import (
    EventProposal,
    EventRecord,
    GameError,
    GameState,
    MetricChange,
    Stage,
    SurpriseRecord,
)


def next_event(content: GameContent, state: GameState) -> BlackSwan | None:
    index = len(state.events)
    return content.events[index] if index < len(content.events) else None


def current_event_card(content: GameContent, state: GameState) -> BlackSwan | None:
    record = state.current_event
    return content.event(record.event_id) if record else None


def event_impact(content: GameContent, state: GameState, event: BlackSwan) -> tuple[MetricChange, ...]:
    """Base hit of the event plus relief from projects already in the strategy."""
    changes: list[MetricChange] = []
    if event.effects:
        changes.append(MetricChange(reason=f"Событие «{event.label}»", deltas=dict(event.effects)))
    for mitigation in event.mitigations:
        if mitigation.project in state.strategy:
            project = content.project(mitigation.project)
            note = f": {mitigation.note}" if mitigation.note else ""
            changes.append(MetricChange(reason=f"Смягчение — {project.label}{note}", deltas=dict(mitigation.effects)))
    return tuple(changes)


def open_next_event(content: GameContent, state: GameState, now: datetime) -> GameState:
    require_stage(state, Stage.EVENTS)
    require_no_vote(state)
    require_drop_resolved(content, state)
    event = next_event(content, state)
    if event is None:
        raise GameError("Все события уже открыты. Можно переходить к следующему этапу.")

    result = state
    for change in event_impact(content, state, event):
        result = log_change(result, change.reason, change.deltas)
    updates: dict[str, object] = {"events": (*result.events, EventRecord(event_id=event.id))}
    if event.budget_limit is not None:
        # A budget cut never raises a budget that a surprise has already cut further.
        updates["budget_limit"] = min(result.budget_limit, event.budget_limit)
    result = result.model_copy(update=updates)
    return start_timer(result, event.label, content.timing.event_minutes, now)


def submit_event_proposal(
    content: GameContent, state: GameState, user_id: int, operational: str, long_term: str
) -> GameState:
    require_stage(state, Stage.EVENTS)
    state.require_player(user_id)
    record = state.current_event
    if record is None:
        raise GameError("Ведущий ещё не открыл ни одного события.")
    limit = content.limits.max_text_length
    proposal = EventProposal(
        user_id=user_id,
        operational=clean_text(operational, limit, field="Оперативное решение"),
        long_term=clean_text(long_term, limit, field="Изменение стратегии"),
    )
    updated = record.model_copy(
        update={"proposals": upsert(record.proposals, proposal, lambda p: p.user_id == user_id)}
    )
    return state.model_copy(update={"events": (*state.events[:-1], updated)})


def apply_surprise(content: GameContent, state: GameState, surprise_id: str) -> GameState:
    if state.is_finished:
        raise GameError("Игра уже завершена.")
    try:
        surprise = content.surprise(surprise_id)
    except KeyError as exc:
        raise GameError("Такой вводной нет.") from exc
    if surprise.budget_delta or surprise.ban_project:
        # An open strategy vote was validated against the old budget and catalogue.
        require_no_vote(state)

    result = log_change(state, f"Вводная «{surprise.label}»", surprise.effects)
    if surprise.budget_delta:
        result = result.model_copy(update={"budget_limit": max(0, result.budget_limit + surprise.budget_delta)})
    if surprise.ban_project:
        result = ban_project(content, result, surprise.ban_project, surprise.title)
    record = SurpriseRecord(title=surprise.label, text=surprise.text, stage=state.stage)
    return result.model_copy(update={"surprises": (*result.surprises, record)})


def announce(content: GameContent, state: GameState, text: str) -> GameState:
    if state.is_finished:
        raise GameError("Игра уже завершена.")
    record = SurpriseRecord(
        title="⚡ Вводная ведущего",
        text=clean_text(text, content.limits.max_text_length, field="Вводная"),
        stage=state.stage,
    )
    return state.model_copy(update={"surprises": (*state.surprises, record)})


def adjust_metric(content: GameContent, state: GameState, metric_id: str, delta: int, reason: str) -> GameState:
    if state.is_finished:
        raise GameError("Игра уже завершена.")
    if delta == 0:
        raise GameError("Изменение должно быть ненулевым.")
    try:
        content.metric(metric_id)
    except KeyError as exc:
        raise GameError("Такого показателя нет.") from exc
    return log_change(state, reason, {metric_id: delta})
