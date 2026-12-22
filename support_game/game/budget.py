"""Stage 2: individual investment proposals and the shared strategy."""

from collections.abc import Iterable

from support_game.content.models import BlackSwan, GameContent
from support_game.game._util import clean_text, require_stage, upsert
from support_game.game.metrics import log_change, negate
from support_game.game.models import BudgetProposal, GameError, GameState, Stage


def order_ids(content: GameContent, ids: Iterable[str]) -> tuple[str, ...]:
    """Validate project ids and return them de-duplicated in catalogue order."""
    wanted = set(ids)
    known = {project.id for project in content.projects}
    unknown = wanted - known
    if unknown:
        raise GameError(f"Неизвестные проекты: {', '.join(sorted(unknown))}.")
    return tuple(project.id for project in content.projects if project.id in wanted)


def selection_cost(content: GameContent, ids: Iterable[str]) -> int:
    return sum(content.project(project_id).cost for project_id in set(ids))


def ids_from_mask(content: GameContent, mask: int) -> tuple[str, ...]:
    return tuple(project.id for index, project in enumerate(content.projects) if mask >> index & 1)


def mask_from_ids(content: GameContent, ids: Iterable[str]) -> int:
    wanted = set(ids)
    return sum(1 << index for index, project in enumerate(content.projects) if project.id in wanted)


def validate_selection(
    content: GameContent, state: GameState, ids: Iterable[str], *, allow_empty: bool = False
) -> tuple[str, ...]:
    ordered = order_ids(content, ids)
    if not ordered and not allow_empty:
        raise GameError("Выберите хотя бы один проект.")
    banned = [content.project(pid).label for pid in ordered if pid in state.banned_projects]
    if banned:
        raise GameError(f"Сейчас недоступно: {', '.join(banned)}.")
    cost = selection_cost(content, ordered)
    if cost > state.budget_limit:
        raise GameError(f"Стоимость {cost} превышает бюджет {state.budget_limit}. Уберите что-нибудь.")
    return ordered


def pending_drop(content: GameContent, state: GameState) -> BlackSwan | None:
    """The first opened event that still requires dropping a project from a non-empty strategy."""
    if not state.strategy:
        return None
    for record in state.events:
        event = content.event(record.event_id)
        if event.requires_drop and not record.drop_done:
            return event
    return None


def require_drop_resolved(content: GameContent, state: GameState) -> None:
    event = pending_drop(content, state)
    if event is not None:
        raise GameError(
            f"Сначала выполните условие события «{event.label}»: откажитесь от одного проекта "
            "(«✂️ Пересмотреть стратегию»)."
        )


def submit_budget_proposal(
    content: GameContent, state: GameState, user_id: int, ids: Iterable[str], argument: str
) -> GameState:
    require_stage(state, Stage.BUDGET)
    state.require_player(user_id)
    ordered = validate_selection(content, state, ids)
    note = clean_text(argument, content.limits.max_text_length, field="Аргумент") if argument.strip() else ""
    proposal = BudgetProposal(user_id=user_id, project_ids=ordered, argument=note)
    proposals = upsert(state.budget_proposals, proposal, lambda p: p.user_id == user_id)
    return state.model_copy(update={"budget_proposals": proposals})


def apply_strategy(content: GameContent, state: GameState, ids: Iterable[str]) -> GameState:
    """Make ``ids`` the adopted strategy and log the metric impact of the difference."""
    new_ids = order_ids(content, ids)
    old_ids = set(state.strategy)
    result = state
    for project in content.projects:
        if project.id in old_ids and project.id not in new_ids:
            result = log_change(result, f"Отказ от проекта «{project.label}»", negate(project.effects))
    for project in content.projects:
        if project.id in new_ids and project.id not in old_ids:
            result = log_change(result, f"Проект «{project.label}» в стратегии", project.effects)
    return result.model_copy(update={"strategy": new_ids, "strategy_adopted": True})


def ban_project(content: GameContent, state: GameState, project_id: str, reason: str) -> GameState:
    project = content.project(project_id)
    result = state
    if project_id in state.strategy:
        result = log_change(result, f"Проект «{project.label}» отменён: {reason}", negate(project.effects))
        result = result.model_copy(update={"strategy": tuple(p for p in result.strategy if p != project_id)})
    if project_id not in result.banned_projects:
        result = result.model_copy(update={"banned_projects": (*result.banned_projects, project_id)})
    return result
