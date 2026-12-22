"""Stage 4: every lead names an unpopular but necessary change and defends it."""

from datetime import datetime

from support_game.content.models import GameContent
from support_game.game._util import clean_text, replace_where, require_stage, upsert
from support_game.game.lifecycle import start_timer
from support_game.game.models import GameError, GameState, Question, Stage, UnpopularEntry


def entry_of(state: GameState, user_id: int) -> UnpopularEntry | None:
    for entry in state.unpopular:
        if entry.user_id == user_id:
            return entry
    return None


def submit_unpopular(content: GameContent, state: GameState, user_id: int, text: str) -> GameState:
    require_stage(state, Stage.UNPOPULAR)
    state.require_player(user_id)
    existing = entry_of(state, user_id)
    if existing is not None and (existing.spoken or state.speaker_id == user_id):
        raise GameError("Вы уже защищаете или защитили своё решение — менять его поздно.")
    entry = UnpopularEntry(user_id=user_id, text=clean_text(text, content.limits.max_text_length, field="Решение"))
    return state.model_copy(update={"unpopular": upsert(state.unpopular, entry, lambda e: e.user_id == user_id)})


def next_speaker(content: GameContent, state: GameState, now: datetime) -> GameState:
    """Close the current defence and hand the floor to the next lead who submitted a decision.

    When nobody is left, ``speaker_id`` becomes ``None``.
    """
    require_stage(state, Stage.UNPOPULAR)
    if not state.unpopular:
        raise GameError("Пока никто не сформулировал непопулярное решение.")

    entries = state.unpopular
    if state.speaker_id is not None:
        entries = replace_where(
            entries, lambda e: e.user_id == state.speaker_id, lambda e: e.model_copy(update={"spoken": True})
        )
    waiting = {e.user_id for e in entries if not e.spoken}
    speaker = next((p for p in state.players if p.user_id in waiting), None)
    result = state.model_copy(update={"unpopular": entries, "speaker_id": speaker.user_id if speaker else None})
    if speaker is None:
        if state.speaker_id is None:
            raise GameError("Все уже выступили.")
        return result.model_copy(update={"timer": None})
    return start_timer(result, f"Защита: {speaker.name}", content.timing.defense_minutes, now)


def ask_question(content: GameContent, state: GameState, user_id: int, text: str) -> GameState:
    require_stage(state, Stage.UNPOPULAR)
    state.require_player(user_id)
    if state.speaker_id is None:
        raise GameError("Сейчас никто не выступает.")
    if state.speaker_id == user_id:
        raise GameError("Нельзя задавать вопросы самому себе 🙂")
    question = Question(user_id=user_id, text=clean_text(text, content.limits.max_text_length, field="Вопрос"))
    entries = replace_where(
        state.unpopular,
        lambda e: e.user_id == state.speaker_id,
        lambda e: e.model_copy(update={"questions": (*e.questions, question)}),
    )
    return state.model_copy(update={"unpopular": entries})
