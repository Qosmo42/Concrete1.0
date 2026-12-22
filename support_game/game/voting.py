"""Team decisions: votes, consensus rules and the once-per-game veto."""

from collections.abc import Iterable

from support_game.content.models import GameContent
from support_game.game._util import clean_text, replace_where, require_no_vote, require_stage, upsert
from support_game.game.budget import apply_strategy, pending_drop, validate_selection
from support_game.game.models import (
    AdoptedSentence,
    Ballot,
    EventDecision,
    GameError,
    GameState,
    Stage,
    Vote,
    VoteKind,
    VoteResult,
    VoteStatus,
)


def open_strategy_vote(content: GameContent, state: GameState, ids: Iterable[str]) -> GameState:
    require_stage(state, Stage.BUDGET, Stage.EVENTS)
    require_no_vote(state)
    event = pending_drop(content, state)
    # Dropping the only project left is a legitimate way to satisfy the event.
    ordered = validate_selection(content, state, ids, allow_empty=event is not None)
    if state.strategy_adopted and set(ordered) == set(state.strategy):
        raise GameError("Состав стратегии не изменился.")

    target = ""
    if event is not None:
        current = set(state.strategy)
        if not set(ordered) < current or len(current) - len(ordered) != 1:
            raise GameError(f"Событие «{event.label}»: нужно отказаться ровно от одного проекта, ничего не добавляя.")
        target = event.id
    return _open(state, VoteKind.STRATEGY, content.voting.strategy_unanimous, target=target, project_ids=ordered)


def open_event_vote(content: GameContent, state: GameState, operational: str, long_term: str) -> GameState:
    require_stage(state, Stage.EVENTS)
    require_no_vote(state)
    record = state.current_event
    if record is None:
        raise GameError("Сначала откройте событие.")
    limit = content.limits.max_text_length
    texts = (
        clean_text(operational, limit, field="Оперативное решение"),
        clean_text(long_term, limit, field="Изменение стратегии"),
    )
    return _open(state, VoteKind.EVENT, content.voting.event_unanimous, target=record.event_id, texts=texts)


def open_sentence_vote(content: GameContent, state: GameState, sentence_id: str, text: str) -> GameState:
    require_stage(state, Stage.STRATEGY)
    require_no_vote(state)
    try:
        content.sentence(sentence_id)
    except KeyError as exc:
        raise GameError("Такого пункта стратегии нет.") from exc
    texts = (clean_text(text, content.limits.max_text_length, field="Формулировка"),)
    return _open(state, VoteKind.SENTENCE, content.voting.sentence_unanimous, target=sentence_id, texts=texts)


def cast_ballot(
    content: GameContent, state: GameState, user_id: int, vote_id: int, ballot: Ballot
) -> tuple[GameState, VoteResult | None]:
    """Record a ballot. The vote closes automatically once every player has voted."""
    vote = _require_open(state, vote_id)
    state.require_player(user_id)
    updated = vote.model_copy(update={"ballots": {**vote.ballots, user_id: ballot}})
    result = state.model_copy(update={"vote": updated})
    if len(updated.ballots) < len(state.players):
        return result, None
    return close_vote(content, result)


def close_vote(content: GameContent, state: GameState) -> tuple[GameState, VoteResult]:
    vote = state.vote
    if vote is None:
        raise GameError("Сейчас нет открытого голосования.")
    adopted = is_adopted(vote, len(state.players))
    outcome = VoteResult(vote=vote, status=VoteStatus.ADOPTED if adopted else VoteStatus.REJECTED)
    closed = _archive(state, outcome)
    return (_apply(content, closed, vote) if adopted else closed), outcome


def cancel_vote(state: GameState) -> tuple[GameState, VoteResult]:
    if state.vote is None:
        raise GameError("Сейчас нет открытого голосования.")
    outcome = VoteResult(vote=state.vote, status=VoteStatus.CANCELLED)
    return _archive(state, outcome), outcome


def ensure_can_veto(state: GameState, user_id: int, vote_id: int) -> None:
    _require_open(state, vote_id)
    if state.require_player(user_id).veto_used:
        raise GameError("Вы уже использовали право вето в этой игре.")


def veto(
    content: GameContent, state: GameState, user_id: int, vote_id: int, alternative: str
) -> tuple[GameState, VoteResult]:
    ensure_can_veto(state, user_id, vote_id)
    text = clean_text(alternative, content.limits.max_text_length, field="Альтернатива")
    outcome = VoteResult(vote=state.vote, status=VoteStatus.VETOED, vetoed_by=user_id, alternative=text)
    players = replace_where(
        state.players,
        lambda p: p.user_id == user_id,
        lambda p: p.model_copy(update={"veto_used": True}),
    )
    return _archive(state.model_copy(update={"players": players}), outcome), outcome


def is_adopted(vote: Vote, player_count: int) -> bool:
    yes = vote.count(Ballot.YES)
    return yes == player_count if vote.unanimous else yes * 2 > player_count


def _open(state: GameState, kind: VoteKind, unanimous: bool, **fields: object) -> GameState:
    vote = Vote(id=state.next_vote_id, kind=kind, unanimous=unanimous, **fields)
    return state.model_copy(update={"vote": vote, "next_vote_id": state.next_vote_id + 1})


def _require_open(state: GameState, vote_id: int) -> Vote:
    if state.vote is None or state.vote.id != vote_id:
        raise GameError("Это голосование уже завершено.")
    return state.vote


def _archive(state: GameState, outcome: VoteResult) -> GameState:
    return state.model_copy(update={"vote": None, "vote_history": (*state.vote_history, outcome)})


def _apply(content: GameContent, state: GameState, vote: Vote) -> GameState:
    match vote.kind:
        case VoteKind.STRATEGY:
            result = apply_strategy(content, state, vote.project_ids)
            if not vote.target:
                return result
            events = replace_where(
                result.events,
                lambda e: e.event_id == vote.target,
                lambda e: e.model_copy(update={"drop_done": True}),
            )
            return result.model_copy(update={"events": events})
        case VoteKind.EVENT:
            decision = EventDecision(operational=vote.texts[0], long_term=vote.texts[1])
            events = replace_where(
                state.events,
                lambda e: e.event_id == vote.target,
                lambda e: e.model_copy(update={"decision": decision}),
            )
            return state.model_copy(update={"events": events})
        case VoteKind.SENTENCE:
            sentence = AdoptedSentence(sentence_id=vote.target, text=vote.texts[0])
            sentences = upsert(state.sentences, sentence, lambda s: s.sentence_id == vote.target)
            return state.model_copy(update={"sentences": sentences})
