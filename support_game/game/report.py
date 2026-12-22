"""Final Markdown report: the strategy with owners, decisions and their consequences."""

from support_game.content.models import GameContent
from support_game.game.budget import selection_cost
from support_game.game.metrics import current_metrics, health_index, metric_values
from support_game.game.models import GameState, VoteKind, VoteStatus, text_of
from support_game.game.unpopular import entry_of

STATUS_TITLES = {
    VoteStatus.ADOPTED: "принято",
    VoteStatus.REJECTED: "отклонено",
    VoteStatus.VETOED: "вето",
    VoteStatus.CANCELLED: "отменено",
}
KIND_TITLES = {VoteKind.STRATEGY: "Стратегия", VoteKind.EVENT: "Событие", VoteKind.SENTENCE: "Пункт стратегии"}


def build_report(content: GameContent, state: GameState) -> str:
    sections = [
        _header(content, state),
        _final_strategy(content, state),
        _metrics(content, state),
        _participants(content, state),
        _budget(content, state),
        _events(content, state),
        _unpopular(state),
        _votes(content, state),
    ]
    return "\n\n".join(section for section in sections if section) + "\n"


def _name(state: GameState, user_id: int | None) -> str:
    player = state.player(user_id) if user_id is not None else None
    return player.name if player else "—"


def _header(content: GameContent, state: GameState) -> str:
    started = state.started_at.strftime("%d.%m.%Y %H:%M UTC")
    status = "игра завершена" if state.is_finished else "игра ещё идёт — промежуточный отчёт"
    return f"# {content.title}\n\nОтчёт по игре №{state.id} · начало {started} · {status}"


def _final_strategy(content: GameContent, state: GameState) -> str:
    lines = ["## 🏆 Итоговая стратегия"]
    for number, sentence in enumerate(content.sentences, start=1):
        text = state.sentence_text(sentence.id) or "_не согласовано_"
        lines.append(f"{number}. **{sentence.prompt}** {text}")
    lines.append(f"{len(content.sentences) + 1}. **{content.commitment_prompt}**")
    for player in state.players:
        lines.append(f"   - {player.name}: {text_of(state.commitments, player.user_id) or '_не указано_'}")
    return "\n".join(lines)


def _metrics(content: GameContent, state: GameState) -> str:
    values = current_metrics(content, state)
    start = metric_values(content, ())
    lines = ["## 📊 Показатели", "| Показатель | Старт | Итог |", "|---|---|---|"]
    for metric in content.metrics:
        lines.append(f"| {metric.emoji} {metric.title} | {start[metric.id]} | {values[metric.id]} |")
    lines.append(
        f"\nИндекс здоровья поддержки: **{health_index(content, start)} → {health_index(content, values)}** из 100"
    )
    lines.append("\n### Журнал изменений")
    for change in state.metric_log:
        deltas = ", ".join(f"{content.metric(m).emoji} {d:+d}" for m, d in change.deltas.items())
        lines.append(f"- {change.reason}: {deltas}")
    return "\n".join(lines)


def _participants(content: GameContent, state: GameState) -> str:
    lines = ["## 🎭 Участники, роли и скрытые цели"]
    for player in state.players:
        role = content.role(player.role_id)
        goal = content.goal(player.goal_id)
        veto = " · вето использовано" if player.veto_used else ""
        profile = f" ({player.position})" if player.position else ""
        lines.append(f"- **{player.name}**{profile} — {role.emoji} {role.title}{veto}")
        lines.append(f"  - Скрытая задача роли: {role.hidden_task}")
        lines.append(f"  - Личная цель: {goal.text}")
        reflection = text_of(state.reflections, player.user_id)
        if reflection:
            lines.append(f"  - Что делал для цели: {reflection}")
    return "\n".join(lines)


def _projects(content: GameContent, ids: tuple[str, ...]) -> str:
    return ", ".join(content.project(pid).label for pid in ids) or "—"


def _budget(content: GameContent, state: GameState) -> str:
    lines = ["## 💰 Бюджет"]
    lines.append(
        f"Итоговая стратегия ({selection_cost(content, state.strategy)}/{state.budget_limit}): "
        f"{_projects(content, state.strategy)}"
    )
    if state.banned_projects:
        lines.append(f"Запрещено вводными: {_projects(content, state.banned_projects)}")
    lines.append("\n### Индивидуальные предложения")
    for proposal in state.budget_proposals:
        argument = f" — «{proposal.argument}»" if proposal.argument else ""
        lines.append(f"- {_name(state, proposal.user_id)}: {_projects(content, proposal.project_ids)}{argument}")
    return "\n".join(lines)


def _events(content: GameContent, state: GameState) -> str:
    if not state.events and not state.surprises:
        return ""
    lines = ["## 🔥 Чёрные лебеди"]
    for record in state.events:
        event = content.event(record.event_id)
        lines.append(f"\n### {event.label}\n{event.description}")
        if record.decision:
            lines.append(f"- **Решение команды:** {record.decision.operational}")
            lines.append(f"- **Изменение стратегии:** {record.decision.long_term}")
        else:
            lines.append("- _Решение команды не зафиксировано_")
        for proposal in record.proposals:
            lines.append(
                f"- {_name(state, proposal.user_id)}: {proposal.operational} / в стратегию: {proposal.long_term}"
            )
    if state.surprises:
        lines.append("\n### ⚡ Неожиданные вводные")
        lines.extend(f"- {record.title}: {record.text}" for record in state.surprises)
    return "\n".join(lines)


def _unpopular(state: GameState) -> str:
    if not state.unpopular:
        return ""
    lines = ["## 🧠 Непопулярные решения"]
    for player in state.players:
        entry = entry_of(state, player.user_id)
        if entry is None:
            continue
        lines.append(f"- **{player.name}:** {entry.text}")
        lines.extend(f"  - ❓ {_name(state, q.user_id)}: {q.text}" for q in entry.questions)
    return "\n".join(lines)


def _votes(content: GameContent, state: GameState) -> str:
    if not state.vote_history:
        return ""
    lines = ["## 🗳 Голосования"]
    for result in state.vote_history:
        vote = result.vote
        subject = _projects(content, vote.project_ids) if vote.kind is VoteKind.STRATEGY else " / ".join(vote.texts)
        line = f"- {KIND_TITLES[vote.kind]}: {subject} — **{STATUS_TITLES[result.status]}**"
        if result.status is VoteStatus.VETOED:
            line += f" ({_name(state, result.vetoed_by)}; альтернатива: {result.alternative})"
        lines.append(line)
    return "\n".join(lines)
