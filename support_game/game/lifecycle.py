"""Game start, stage transitions and timers."""

import random
from collections.abc import Sequence
from datetime import datetime, timedelta

from support_game.content.models import GameContent
from support_game.game._util import replace_where, require_no_vote
from support_game.game.budget import require_drop_resolved
from support_game.game.models import (
    STAGE_ORDER,
    GameError,
    GameState,
    Participant,
    Player,
    Stage,
    Timer,
    VoteResult,
    VoteStatus,
)

EXTRA_TIME_LABEL = "Дополнительное время"


def new_game(content: GameContent, participants: Sequence[Participant], rng: random.Random, now: datetime) -> GameState:
    count = len(participants)
    if count < content.limits.min_players:
        raise GameError(f"Для игры нужно минимум {content.limits.min_players} игрока, сейчас {count}.")
    if count > len(content.roles):
        raise GameError(f"Ролей всего {len(content.roles)}, а игроков {count}. Уменьшите состав или добавьте роли.")

    roles = rng.sample(list(content.roles), count)
    goals = rng.sample(list(content.goals), count)
    players = tuple(
        Player(**participant.model_dump(), role_id=role.id, goal_id=goal.id)
        for participant, role, goal in zip(participants, roles, goals, strict=True)
    )
    state = GameState(players=players, budget_limit=content.budget, started_at=now)
    return start_stage_timer(content, state, now)


def next_stage(stage: Stage) -> Stage:
    if stage is Stage.FINISHED:
        raise GameError("Игра уже завершена.")
    return STAGE_ORDER[STAGE_ORDER.index(stage) + 1]


def advance_stage(content: GameContent, state: GameState, now: datetime) -> GameState:
    require_no_vote(state)
    if state.stage is Stage.BUDGET and not state.strategy_adopted:
        raise GameError("Сначала примите общую стратегию голосованием — без неё «чёрные лебеди» не начнутся.")
    if state.stage is Stage.EVENTS:
        require_drop_resolved(content, state)

    target = next_stage(state.stage)
    moved = state.model_copy(update={"stage": target, "speaker_id": None})
    if target is Stage.FINISHED:
        return moved.model_copy(update={"finished_at": now, "timer": None})
    return start_stage_timer(content, moved, now)


def abort_game(state: GameState, now: datetime) -> GameState:
    if state.is_finished:
        raise GameError("Игра уже завершена.")
    history = state.vote_history
    if state.vote is not None:
        history = (*history, VoteResult(vote=state.vote, status=VoteStatus.CANCELLED))
    return state.model_copy(
        update={
            "stage": Stage.FINISHED,
            "finished_at": now,
            "timer": None,
            "vote": None,
            "vote_history": history,
        }
    )


def mark_card_seen(state: GameState, user_id: int) -> GameState:
    state.require_player(user_id)
    players = replace_where(
        state.players,
        lambda p: p.user_id == user_id,
        lambda p: p.model_copy(update={"card_seen": True}),
    )
    return state.model_copy(update={"players": players})


def start_stage_timer(content: GameContent, state: GameState, now: datetime) -> GameState:
    info = content.stages.get(state.stage.value)
    if info is None or info.minutes <= 0:
        return state.model_copy(update={"timer": None})
    return start_timer(state, info.title, info.minutes, now)


def start_timer(state: GameState, label: str, minutes: int, now: datetime) -> GameState:
    timer = Timer(id=state.next_timer_id, label=label, deadline=now + timedelta(minutes=minutes))
    return state.model_copy(update={"timer": timer, "next_timer_id": state.next_timer_id + 1})


def extend_timer(state: GameState, minutes: int, now: datetime) -> GameState:
    if state.timer is None:
        return start_timer(state, EXTRA_TIME_LABEL, minutes, now)
    base = max(state.timer.deadline, now)
    timer = Timer(id=state.next_timer_id, label=state.timer.label, deadline=base + timedelta(minutes=minutes))
    return state.model_copy(update={"timer": timer, "next_timer_id": state.next_timer_id + 1})


def stop_timer(state: GameState) -> GameState:
    if state.timer is None:
        raise GameError("Таймер не запущен.")
    return state.model_copy(update={"timer": None})


def mark_timer_warned(state: GameState, timer_id: int) -> GameState:
    if state.timer is None or state.timer.id != timer_id:
        return state
    return state.model_copy(update={"timer": state.timer.model_copy(update={"warning_sent": True})})


def expire_timer(state: GameState, timer_id: int) -> GameState:
    if state.timer is None or state.timer.id != timer_id:
        return state
    return state.model_copy(update={"timer": None})
