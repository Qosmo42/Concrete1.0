"""Stage 5 proposals, personal commitments and the final reveal reflections."""

from support_game.content.models import GameContent
from support_game.game._util import clean_text, require_stage, upsert
from support_game.game.models import GameError, GameState, SentenceProposal, Stage, UserText


def submit_sentence_proposal(
    content: GameContent, state: GameState, user_id: int, sentence_id: str, text: str
) -> GameState:
    require_stage(state, Stage.STRATEGY)
    state.require_player(user_id)
    try:
        content.sentence(sentence_id)
    except KeyError as exc:
        raise GameError("Такого пункта стратегии нет.") from exc
    proposal = SentenceProposal(
        user_id=user_id,
        sentence_id=sentence_id,
        text=clean_text(text, content.limits.max_text_length, field="Формулировка"),
    )
    proposals = upsert(
        state.sentence_proposals,
        proposal,
        lambda p: p.user_id == user_id and p.sentence_id == sentence_id,
    )
    return state.model_copy(update={"sentence_proposals": proposals})


def submit_commitment(content: GameContent, state: GameState, user_id: int, text: str) -> GameState:
    require_stage(state, Stage.STRATEGY, Stage.REVEAL)
    return _store_text(content, state, "commitments", user_id, text, "Обязательство")


def submit_reflection(content: GameContent, state: GameState, user_id: int, text: str) -> GameState:
    require_stage(state, Stage.REVEAL)
    return _store_text(content, state, "reflections", user_id, text, "Рассказ")


def _store_text(content: GameContent, state: GameState, field: str, user_id: int, text: str, title: str) -> GameState:
    state.require_player(user_id)
    item = UserText(user_id=user_id, text=clean_text(text, content.limits.max_text_length, field=title))
    items = upsert(getattr(state, field), item, lambda i: i.user_id == user_id)
    return state.model_copy(update={field: items})
