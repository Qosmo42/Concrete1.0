"""Telegram message texts (HTML parse mode). All user-provided text goes through ``esc``."""

from collections.abc import Mapping
from datetime import datetime
from html import escape

from support_game.content.models import BlackSwan, GameContent
from support_game.game.budget import pending_drop, selection_cost
from support_game.game.events import current_event_card, next_event
from support_game.game.metrics import current_metrics, health_index
from support_game.game.models import (
    Ballot,
    GameState,
    MetricChange,
    Player,
    Stage,
    Vote,
    VoteKind,
    VoteResult,
    VoteStatus,
    text_of,
)
from support_game.game.unpopular import entry_of
from support_game.team.models import Member, roles_title

BAR_CELLS = 10
FINISHED_TITLE = "🏁 Игра завершена"


def esc(value: object) -> str:
    return escape(str(value), quote=False)


def name_of(state: GameState, user_id: int | None) -> str:
    player = state.player(user_id) if user_id is not None else None
    return esc(player.name) if player else "—"


def stage_title(content: GameContent, stage: Stage) -> str:
    info = content.stages.get(stage.value)
    return info.title if info else FINISHED_TITLE


def bar(value: int) -> str:
    filled = round(value / (100 / BAR_CELLS))
    return "▰" * filled + "▱" * (BAR_CELLS - filled)


def deltas_inline(content: GameContent, deltas: Mapping[str, int]) -> str:
    return ", ".join(f"{content.metric(m).emoji} {d:+d}" for m, d in deltas.items() if d)


def metrics_block(content: GameContent, state: GameState) -> str:
    values = current_metrics(content, state)
    lines = ["<b>📊 Показатели</b>"]
    for metric in content.metrics:
        hint = " <i>(меньше — лучше)</i>" if not metric.higher_is_better else ""
        lines.append(f"{metric.emoji} {bar(values[metric.id])} {values[metric.id]} — {metric.title}{hint}")
    lines.append(f"🩺 Индекс здоровья поддержки: <b>{health_index(content, values)}</b>/100")
    return "\n".join(lines)


def changes_block(content: GameContent, changes: tuple[MetricChange, ...]) -> str:
    if not changes:
        return "Показатели не изменились."
    return "\n".join(f"• {esc(c.reason)}: {deltas_inline(content, c.deltas)}" for c in changes)


def projects_lines(content: GameContent, ids: tuple[str, ...]) -> str:
    if not ids:
        return "—"
    return "\n".join(f"• {content.project(pid).label} — {content.project(pid).cost}" for pid in ids)


def budget_line(content: GameContent, state: GameState, ids: tuple[str, ...]) -> str:
    return f"💰 {selection_cost(content, ids)}/{state.budget_limit} очков"


def timer_line(state: GameState, now: datetime) -> str:
    if state.timer is None:
        return "⏱ Таймер не запущен"
    seconds = max(0, int((state.timer.deadline - now).total_seconds()))
    return f"⏱ {esc(state.timer.label)}: осталось {seconds // 60}:{seconds % 60:02d}"


def role_card(content: GameContent, player: Player) -> str:
    role = content.role(player.role_id)
    goal = content.goal(player.goal_id)
    veto = "уже использовано" if player.veto_used else "есть (одно на игру, с обязательной альтернативой)"
    return (
        f"🃏 <b>Секретная карточка</b> — не показывайте её другим!\n\n"
        f"<b>Тимлид №{role.number} — {role.emoji} «{esc(role.title)}»</b>\n"
        f"{esc(role.value)}\n<i>Позиция:</i> {esc(role.position)}\n\n"
        f"🎯 <b>Скрытая задача роли:</b> {esc(role.hidden_task)}\n"
        f"🕵️ <b>Личная скрытая цель:</b> {esc(goal.text)}\n\n"
        f"⛔ Право вето: {veto}."
    )


def stage_intro(content: GameContent, stage: Stage) -> str:
    info = content.stages.get(stage.value)
    if info is None:
        return FINISHED_TITLE
    duration = f"\n⏱ {info.minutes} мин." if info.minutes else ""
    return f"<b>{info.title}</b>{duration}\n\n{esc(info.intro.strip())}"


def legend(content: GameContent) -> str:
    return f"<b>{content.title}</b>\n\n📖 {esc(content.legend.strip())}"


def projects_catalogue(content: GameContent, state: GameState) -> str:
    lines = [f"<b>Карточки проектов</b> (бюджет: {state.budget_limit} очков)"]
    for project in content.projects:
        banned = " 🚫 недоступно" if project.id in state.banned_projects else ""
        lines.append(f"• {project.label} — <b>{project.cost}</b>{banned}")
    return "\n".join(lines)


def event_card(content: GameContent, state: GameState, event: BlackSwan, changes: tuple[MetricChange, ...]) -> str:
    number = len(state.events)
    parts = [
        f"<b>{event.emoji} Событие №{number}. «{esc(event.title)}»</b>",
        esc(event.description),
        f"❓ <b>{esc(event.question)}</b>",
        "Предложите оперативное решение и изменение долгосрочной стратегии.",
        f"<b>Последствия:</b>\n{changes_block(content, changes)}",
    ]
    if event.budget_limit is not None:
        parts.append(f"💰 Новый бюджет: <b>{event.budget_limit}</b> очков.")
    if event.requires_drop:
        parts.append("✂️ От одного проекта стратегии нужно отказаться — ведущий поставит пересмотр на голосование.")
    parts.append(metrics_block(content, state))
    return "\n\n".join(parts)


def vote_subject(content: GameContent, vote: Vote) -> str:
    match vote.kind:
        case VoteKind.STRATEGY:
            cost = selection_cost(content, vote.project_ids)
            return f"<b>Стратегия ({cost} очков):</b>\n{projects_lines(content, vote.project_ids)}"
        case VoteKind.EVENT:
            event = content.event(vote.target)
            return (
                f"<b>Решение по событию {event.label}</b>\n"
                f"⚡ Оперативно: {esc(vote.texts[0])}\n🧭 В стратегию: {esc(vote.texts[1])}"
            )
        case VoteKind.SENTENCE:
            sentence = content.sentence(vote.target)
            return f"<b>{esc(sentence.prompt)}</b>\n{esc(vote.texts[0])}"


def vote_card(content: GameContent, vote: Vote) -> str:
    rule = "нужно согласие всех" if vote.unanimous else "нужно большинство"
    return f"🗳 <b>Голосование №{vote.id}</b> ({rule}, вето блокирует)\n\n{vote_subject(content, vote)}"


def vote_progress(state: GameState, vote: Vote) -> str:
    yes, no = vote.count(Ballot.YES), vote.count(Ballot.NO)
    return f"🗳 Голосов: {len(vote.ballots)}/{len(state.players)} (✅ {yes} · ❌ {no})"


def vote_result(content: GameContent, before: GameState, after: GameState, result: VoteResult) -> str:
    vote = result.vote
    head = {
        VoteStatus.ADOPTED: "✅ <b>Решение принято</b>",
        VoteStatus.REJECTED: "❌ <b>Решение не принято</b>",
        VoteStatus.VETOED: f"⛔ <b>Вето!</b> {name_of(after, result.vetoed_by)} блокирует решение",
        VoteStatus.CANCELLED: "✖️ <b>Голосование отменено ведущим</b>",
    }[result.status]
    lines = [head, vote_subject(content, vote)]
    if result.status in (VoteStatus.ADOPTED, VoteStatus.REJECTED):
        missing = len(after.players) - len(vote.ballots)
        lines.append(f"✅ {vote.count(Ballot.YES)} · ❌ {vote.count(Ballot.NO)} · не голосовали: {missing}")
    if result.status is VoteStatus.VETOED:
        lines.append(f"💡 <b>Альтернатива:</b> {esc(result.alternative)}")
    if result.status is VoteStatus.ADOPTED and vote.kind is VoteKind.STRATEGY:
        new_changes = after.metric_log[len(before.metric_log) :]
        lines.append(f"<b>Последствия:</b>\n{changes_block(content, new_changes)}")
        lines.append(metrics_block(content, after))
    return "\n\n".join(lines)


def status_text(content: GameContent, state: GameState | None, now: datetime) -> str:
    if state is None:
        return "Игра ещё не начиналась."
    lines = [f"<b>{content.title}</b>", f"Этап: <b>{stage_title(content, state.stage)}</b>"]
    if not state.is_finished:
        lines.append(timer_line(state, now))
    event = current_event_card(content, state)
    if event is not None:
        lines.append(f"Текущее событие: {event.label} ({len(state.events)}/{len(content.events)})")
    strategy = projects_lines(content, state.strategy) if state.strategy_adopted else "ещё не принята"
    lines.append(f"\n<b>Стратегия</b> ({budget_line(content, state, state.strategy)}):\n{strategy}")
    if state.vote is not None:
        lines.append(f"\n{vote_progress(state, state.vote)}")
    lines.append("\n" + metrics_block(content, state))
    return "\n".join(lines)


def _stage_details(content: GameContent, state: GameState) -> list[str]:
    players = len(state.players)
    match state.stage:
        case Stage.ROLES:
            return [f"Ознакомились с карточками: {sum(p.card_seen for p in state.players)}/{players}"]
        case Stage.BUDGET:
            return [f"Индивидуальных предложений: {len(state.budget_proposals)}/{players}"]
        case Stage.EVENTS:
            lines = []
            record = state.current_event
            if record is not None:
                decided = "✅ зафиксировано" if record.decision else "не зафиксировано"
                lines.append(f"Предложений по событию: {len(record.proposals)}/{players} · решение: {decided}")
            if pending_drop(content, state) is not None:
                lines.append("✂️ Нужно пересмотреть стратегию: отказаться от одного проекта")
            upcoming = next_event(content, state)
            lines.append(f"Следующее событие: {upcoming.label}" if upcoming else "Все события открыты")
            return lines
        case Stage.UNPOPULAR:
            spoken = sum(e.spoken for e in state.unpopular)
            speaker = f" · выступает: {name_of(state, state.speaker_id)}" if state.speaker_id else ""
            return [f"Сформулировали: {len(state.unpopular)}/{players} · выступили: {spoken}{speaker}"]
        case Stage.STRATEGY:
            done = sum(1 for s in content.sentences if state.sentence_text(s.id))
            return [
                f"Согласовано пунктов: {done}/{len(content.sentences)} · "
                f"обязательств: {len(state.commitments)}/{players}"
            ]
        case Stage.REVEAL:
            return [f"Рассказали о своих целях: {len(state.reflections)}/{players}"]
        case _:
            return []


def host_panel(content: GameContent, state: GameState | None, now: datetime) -> str:
    if state is None:
        return "🎛 <b>Панель ведущего</b>\nИдёт сбор команды."
    if state.is_finished:
        return "🎛 <b>Панель ведущего</b>\nИгра завершена."
    lines = [
        "🎛 <b>Панель ведущего</b>",
        f"Этап: <b>{stage_title(content, state.stage)}</b>",
        timer_line(state, now),
        *_stage_details(content, state),
    ]
    if state.vote is not None:
        lines.append(vote_progress(state, state.vote))
    return "\n".join(lines)


def reveal_text(content: GameContent, state: GameState) -> str:
    lines = ["🎭 <b>Раскрываем карты</b>"]
    for player in state.players:
        role = content.role(player.role_id)
        goal = content.goal(player.goal_id)
        lines.append(
            f"\n<b>{esc(player.name)}</b> — {role.emoji} «{esc(role.title)}»\n"
            f"🎯 {esc(role.hidden_task)}\n🕵️ {esc(goal.text)}"
        )
    lines.append("\nРасскажите, что вы делали для достижения своих целей (кнопка «Мои действия»).")
    return "\n".join(lines)


def final_summary(content: GameContent, state: GameState) -> str:
    lines = ["🏁 <b>Игра завершена! Итоговая стратегия</b>"]
    for number, sentence in enumerate(content.sentences, start=1):
        text = state.sentence_text(sentence.id)
        lines.append(f"{number}. <b>{esc(sentence.prompt)}</b> {esc(text) if text else '<i>не согласовано</i>'}")
    lines.append(f"{len(content.sentences) + 1}. <b>{esc(content.commitment_prompt)}</b>")
    for player in state.players:
        commitment = text_of(state.commitments, player.user_id)
        lines.append(f"   • {esc(player.name)}: {esc(commitment) if commitment else '<i>не указано</i>'}")
    lines.append("\n" + metrics_block(content, state))
    lines.append("\nПолный отчёт — в файле ниже.")
    return "\n".join(lines)


def speaker_text(content: GameContent, state: GameState) -> str:
    entry = entry_of(state, state.speaker_id) if state.speaker_id else None
    if entry is None:
        return "🎤 Все выступили. Ведущий может переходить к формированию стратегии."
    return (
        f"🎤 <b>Слово — {name_of(state, entry.user_id)}</b> ({content.timing.defense_minutes} мин.)\n\n"
        f"🧠 Непопулярное решение: {esc(entry.text)}\n\nОстальные — задавайте неудобные вопросы."
    )


def game_message(game_id: int, text: str) -> str:
    return f"<b>Игра №{game_id}</b>\n{text}"


def member_line(member: Member) -> str:
    status = "✅" if member.is_registered else "⏳ не запускал бота"
    return (
        f"• {esc(member.name)} · {esc(member.position)} · <code>{member.user_id}</code> — "
        f"{roles_title(member.roles)} {status}"
    )


def rules_text(content: GameContent) -> str:
    stages = "\n".join(
        f"• {info.title}" + (f" — {info.minutes} мин." if info.minutes else "") for info in content.stages.values()
    )
    return (
        f"{legend(content)}\n\n<b>Этапы</b>\n{stages}\n\n"
        "<b>Механики</b>\n"
        "• Скрытые цели — раскрываются в конце игры.\n"
        "• Право вето — один раз за игру, только с альтернативой.\n"
        "• Неожиданные вводные — ведущий объявляет в любой момент.\n"
        "• Четыре показателя — каждое решение меняет состояние системы.\n\n"
        "Кнопки внизу: «Мои действия» — что можно сделать сейчас, «Статус» — этап, таймер и показатели."
    )
