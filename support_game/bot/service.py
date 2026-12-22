"""Application service: runs engine transitions under a lock, persists them and decides who hears what."""

import asyncio
import random
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime

from aiogram.types import InlineKeyboardMarkup

from support_game.bot import keyboards as kb
from support_game.bot import texts
from support_game.bot.outgoing import Outgoing
from support_game.bot.texts import esc, name_of
from support_game.content.models import GameContent
from support_game.game import budget, events, final, lifecycle, unpopular, voting
from support_game.game.models import Ballot, GameError, GameState, Participant, Player, Stage, Timer, VoteResult
from support_game.game.report import build_report
from support_game.game.repository import GameRepository
from support_game.team.models import MemberSpec, Role, TeamError
from support_game.team.service import TeamService

Messages = tuple[Outgoing, ...]
TimerListener = Callable[[Timer | None], None]
BALLOT_TITLES = {Ballot.YES: "✅ за", Ballot.NO: "❌ против"}


def utc_now() -> datetime:
    return datetime.now(UTC)


@dataclass(frozen=True)
class Audience:
    players: tuple[int, ...]
    staff: tuple[int, ...]
    hosts: tuple[int, ...]

    @property
    def everyone(self) -> tuple[int, ...]:
        return (*self.players, *self.staff)


class GameService:
    def __init__(
        self,
        content: GameContent,
        games: GameRepository,
        team: TeamService,
        game_id: int,
        *,
        clock: Callable[[], datetime] = utc_now,
        rng: random.Random | None = None,
    ) -> None:
        self.content = content
        self.id = game_id
        self._games = games
        self._team = team
        self._clock = clock
        self._rng = rng or random.SystemRandom()
        self._lock = asyncio.Lock()
        self._state: GameState | None = None
        self._timer_listener: TimerListener | None = None

    # --- infrastructure ------------------------------------------------------

    async def load(self) -> GameState | None:
        self._state = await self._games.get(self.id)
        return self._state

    def on_timer_change(self, listener: TimerListener) -> None:
        self._timer_listener = listener

    @property
    def state(self) -> GameState | None:
        return self._state

    def now(self) -> datetime:
        return self._clock()

    def active(self) -> GameState:
        if self._state is None or self._state.is_finished:
            raise GameError("Сейчас нет активной игры.")
        return self._state

    async def _apply[T](
        self, action: Callable[[GameState, datetime], tuple[GameState, T]]
    ) -> tuple[GameState, GameState, T]:
        async with self._lock:
            before = self.active()
            now = self._clock()
            after, extra = action(before, now)
            await self._games.save(after, now)
            self._state = after
            self._notify_timer(before.timer, after.timer)
        return before, after, extra

    async def _change(self, action: Callable[[GameState, datetime], GameState]) -> tuple[GameState, GameState]:
        before, after, _ = await self._apply(lambda state, now: (action(state, now), None))
        return before, after

    def _notify_timer(self, old: Timer | None, new: Timer | None) -> None:
        if old != new and self._timer_listener is not None:
            self._timer_listener(new)

    async def _audience(self, state: GameState) -> Audience:
        players = state.player_ids
        members = await self._team.members()
        staff = tuple(
            m.user_id
            for m in members
            if m.is_registered and m.user_id not in players and (m.is_host or m.has(Role.OBSERVER))
        )
        hosts = tuple(m.user_id for m in members if m.is_host and m.is_registered)
        return Audience(players=players, staff=staff, hosts=hosts)

    async def _broadcast(self, state: GameState, text: str, *, panel: bool = False) -> Messages:
        audience = await self._audience(state)
        messages = (self.outgoing(audience.everyone, text),)
        return (*messages, self.panel_for(audience.hosts)) if panel else messages

    def panel_for(self, host_ids: tuple[int, ...]) -> Outgoing:
        state = self._state
        return self.outgoing(
            host_ids, texts.host_panel(self.content, state, self.now()), kb.host_panel(self.content, state)
        )

    def _per_player(
        self, state: GameState, text: str, markup: Callable[[Player], InlineKeyboardMarkup | None]
    ) -> Messages:
        return tuple(self.outgoing((p.user_id,), text, markup(p)) for p in state.players)

    def _actions_markup(self, state: GameState) -> Callable[[Player], InlineKeyboardMarkup]:
        return lambda player: kb.player_actions(self.content, state, player)

    # --- lifecycle -------------------------------------------------------------

    @property
    def status(self) -> str:
        if self._state is None:
            return "сбор команды"
        return "завершена" if self._state.is_finished else "идёт"

    def outgoing(
        self,
        user_ids: tuple[int, ...],
        text: str,
        markup: InlineKeyboardMarkup | None = None,
        document: tuple[str, bytes] | None = None,
    ) -> Outgoing:
        return Outgoing(user_ids, texts.game_message(self.id, text), kb.for_game(self.id, markup), document)

    async def add_member(self, member: MemberSpec) -> None:
        async with self._lock:
            self.ensure_draft()
            await self._team.add(member)

    async def edit_member(self, user_id: int, role: Role | None) -> None:
        async with self._lock:
            self.ensure_draft()
            await self._team.edit(user_id, role)

    def ensure_draft(self) -> None:
        if self._state is not None:
            raise TeamError("Состав команды фиксируется при запуске игры.")

    async def start_game(self) -> Messages:
        async with self._lock:
            if self._state is not None:
                raise GameError("Эту игру уже запускали. Для следующей игры используйте /newgame.")
            players = [m for m in await self._team.members() if m.is_player]
            missing = [m.name for m in players if not m.is_registered]
            if missing:
                raise GameError("Ещё не запустили бота (нужно отправить ему /start): " + ", ".join(missing))
            participants = [Participant(user_id=m.user_id, name=m.name, position=m.position) for m in players]
            now = self._clock()
            state = lifecycle.new_game(self.content, participants, self._rng, now).model_copy(update={"id": self.id})
            await self._games.save(state, now)
            self._state = state
            self._notify_timer(None, state.timer)
        audience = await self._audience(state)
        intro = f"{texts.legend(self.content)}\n\n{texts.stage_intro(self.content, state.stage)}"
        cards = tuple(
            self.outgoing((p.user_id,), texts.role_card(self.content, p), kb.card_ack()) for p in state.players
        )
        return (self.outgoing(audience.everyone, intro), *cards, self.panel_for(audience.hosts))

    async def advance(self) -> Messages:
        _, after = await self._change(lambda state, now: lifecycle.advance_stage(self.content, state, now))
        return await self._stage_messages(after)

    async def abort(self) -> Messages:
        _, after = await self._change(lambda state, now: lifecycle.abort_game(state, now))
        return await self._broadcast(after, "🛑 Ведущий прервал игру.", panel=True)

    async def _stage_messages(self, state: GameState) -> Messages:
        audience = await self._audience(state)
        if state.is_finished:
            summary = texts.final_summary(self.content, state)
            return (
                self.outgoing(audience.everyone, summary),
                self.report_for(audience.everyone),
                self.panel_for(audience.hosts),
            )
        intro = texts.stage_intro(self.content, state.stage)
        if state.stage is Stage.BUDGET:
            intro = f"{intro}\n\n{texts.projects_catalogue(self.content, state)}"
        if state.stage is Stage.UNPOPULAR and self.content.unpopular_examples:
            examples = "\n".join(f"• {esc(example)}" for example in self.content.unpopular_examples)
            intro = f"{intro}\n\n<b>Примеры:</b>\n{examples}"
        if state.stage is Stage.REVEAL:
            intro = f"{intro}\n\n{texts.reveal_text(self.content, state)}"
        return (
            *self._per_player(state, intro, self._actions_markup(state)),
            self.outgoing(audience.staff, intro),
            self.panel_for(audience.hosts),
        )

    async def card_seen(self, user_id: int) -> Messages:
        _, after = await self._change(lambda state, _now: lifecycle.mark_card_seen(state, user_id))
        seen = sum(p.card_seen for p in after.players)
        audience = await self._audience(after)
        note = f"✅ {name_of(after, user_id)} ознакомился с карточкой ({seen}/{len(after.players)})"
        return (self.outgoing(audience.hosts, note),)

    # --- stage 2 -----------------------------------------------------------------

    async def submit_budget_proposal(self, user_id: int, mask: int, argument: str) -> Messages:
        ids = budget.ids_from_mask(self.content, mask)
        _, after = await self._change(
            lambda state, _now: budget.submit_budget_proposal(self.content, state, user_id, ids, argument)
        )
        proposal = next(p for p in after.budget_proposals if p.user_id == user_id)
        text = (
            f"💡 <b>Предложение {name_of(after, user_id)}</b> "
            f"({texts.budget_line(self.content, after, proposal.project_ids)}):\n"
            f"{texts.projects_lines(self.content, proposal.project_ids)}"
        )
        if proposal.argument:
            text += f"\n\n🗣 {esc(proposal.argument)}"
        return await self._broadcast(after, text)

    # --- votes -------------------------------------------------------------------

    async def open_strategy_vote(self, mask: int) -> Messages:
        ids = budget.ids_from_mask(self.content, mask)
        _, after = await self._change(lambda state, _now: voting.open_strategy_vote(self.content, state, ids))
        return await self._vote_opened(after)

    async def open_event_vote(self, operational: str, long_term: str) -> Messages:
        _, after = await self._change(
            lambda state, _now: voting.open_event_vote(self.content, state, operational, long_term)
        )
        return await self._vote_opened(after)

    async def open_sentence_vote(self, sentence_id: str, text: str) -> Messages:
        _, after = await self._change(
            lambda state, _now: voting.open_sentence_vote(self.content, state, sentence_id, text)
        )
        return await self._vote_opened(after)

    async def _vote_opened(self, state: GameState) -> Messages:
        vote = state.vote
        if vote is None:
            return ()
        audience = await self._audience(state)
        card = texts.vote_card(self.content, vote)
        return (
            *self._per_player(state, card, lambda p: kb.vote_buttons(vote, can_veto=not p.veto_used)),
            self.outgoing(audience.staff, card),
            self.panel_for(audience.hosts),
        )

    def vote_card_for(self, user_id: int) -> Outgoing:
        state = self.active()
        if state.vote is None:
            raise GameError("Сейчас нет открытого голосования.")
        player = state.require_player(user_id)
        return self.outgoing(
            (user_id,),
            texts.vote_card(self.content, state.vote),
            kb.vote_buttons(state.vote, can_veto=not player.veto_used),
        )

    async def cast_ballot(self, user_id: int, vote_id: int, ballot: Ballot) -> Messages:
        before, after, result = await self._apply(
            lambda state, _now: voting.cast_ballot(self.content, state, user_id, vote_id, ballot)
        )
        if result is not None:
            return await self._vote_closed(before, after, result)
        audience = await self._audience(after)
        note = f"🗳 {name_of(after, user_id)}: {BALLOT_TITLES[ballot]} · {texts.vote_progress(after, after.vote)}"
        return (self.outgoing(audience.staff, note),)

    def ensure_can_veto(self, user_id: int, vote_id: int) -> None:
        voting.ensure_can_veto(self.active(), user_id, vote_id)

    async def veto(self, user_id: int, vote_id: int, alternative: str) -> Messages:
        before, after, result = await self._apply(
            lambda state, _now: voting.veto(self.content, state, user_id, vote_id, alternative)
        )
        return await self._vote_closed(before, after, result)

    async def close_vote(self) -> Messages:
        before, after, result = await self._apply(lambda state, _now: voting.close_vote(self.content, state))
        return await self._vote_closed(before, after, result)

    async def cancel_vote(self) -> Messages:
        before, after, result = await self._apply(lambda state, _now: voting.cancel_vote(state))
        return await self._vote_closed(before, after, result)

    async def _vote_closed(self, before: GameState, after: GameState, result: VoteResult) -> Messages:
        return await self._broadcast(after, texts.vote_result(self.content, before, after, result), panel=True)

    # --- stage 3 -----------------------------------------------------------------

    async def open_next_event(self) -> Messages:
        before, after = await self._change(lambda state, now: events.open_next_event(self.content, state, now))
        event = self.content.event(after.current_event.event_id)
        changes = after.metric_log[len(before.metric_log) :]
        card = texts.event_card(self.content, after, event, changes)
        audience = await self._audience(after)
        markup = kb.single_action("✍️ Предложить решение", "event")
        return (
            *self._per_player(after, card, lambda _p: markup),
            self.outgoing(audience.staff, card),
            self.panel_for(audience.hosts),
        )

    async def submit_event_proposal(self, user_id: int, operational: str, long_term: str) -> Messages:
        _, after = await self._change(
            lambda state, _now: events.submit_event_proposal(self.content, state, user_id, operational, long_term)
        )
        text = (
            f"✍️ <b>{name_of(after, user_id)}</b> предлагает:\n"
            f"⚡ Оперативно: {esc(operational.strip())}\n🧭 В стратегию: {esc(long_term.strip())}"
        )
        return await self._broadcast(after, text)

    async def apply_surprise(self, surprise_id: str) -> Messages:
        before, after = await self._change(lambda state, _now: events.apply_surprise(self.content, state, surprise_id))
        return await self._surprise_messages(before, after)

    async def announce(self, text: str) -> Messages:
        before, after = await self._change(lambda state, _now: events.announce(self.content, state, text))
        return await self._surprise_messages(before, after)

    async def _surprise_messages(self, before: GameState, after: GameState) -> Messages:
        record = after.surprises[-1]
        changes = after.metric_log[len(before.metric_log) :]
        parts = [f"⚡ <b>Неожиданная вводная: {esc(record.title)}</b>", esc(record.text)]
        if changes:
            parts.append(f"<b>Последствия:</b>\n{texts.changes_block(self.content, changes)}")
        if after.budget_limit != before.budget_limit:
            parts.append(f"💰 Бюджет: {before.budget_limit} → <b>{after.budget_limit}</b>")
        if after.strategy_adopted and budget.selection_cost(self.content, after.strategy) > after.budget_limit:
            parts.append("⚠️ Стратегия больше не помещается в бюджет — её нужно пересмотреть.")
        if changes:
            parts.append(texts.metrics_block(self.content, after))
        return await self._broadcast(after, "\n\n".join(parts), panel=True)

    async def adjust(self, metric_id: str, delta: int) -> Messages:
        state = self.active()
        event = events.current_event_card(self.content, state) if state.stage is Stage.EVENTS else None
        context = event.label if event else texts.stage_title(self.content, state.stage)
        reason = f"Оценка ведущего ({context})"
        _, after = await self._change(
            lambda current, _now: events.adjust_metric(self.content, current, metric_id, delta, reason)
        )
        metric = self.content.metric(metric_id)
        text = (
            f"⚖️ {esc(reason)}: {metric.emoji} {metric.title} {delta:+d}\n\n{texts.metrics_block(self.content, after)}"
        )
        return await self._broadcast(after, text)

    # --- stage 4 -----------------------------------------------------------------

    async def submit_unpopular(self, user_id: int, text: str) -> Messages:
        _, after = await self._change(
            lambda state, _now: unpopular.submit_unpopular(self.content, state, user_id, text)
        )
        audience = await self._audience(after)
        note = f"🧠 {name_of(after, user_id)} сформулировал решение ({len(after.unpopular)}/{len(after.players)})"
        return (
            self.outgoing((user_id,), "🧠 Решение сохранено. Его увидят все, когда ведущий даст вам слово."),
            self.outgoing(audience.hosts, note),
        )

    async def next_speaker(self) -> Messages:
        _, after = await self._change(lambda state, now: unpopular.next_speaker(self.content, state, now))
        text = texts.speaker_text(self.content, after)
        audience = await self._audience(after)
        if after.speaker_id is None:
            return await self._broadcast(after, text, panel=True)
        question = kb.single_action("❓ Задать неудобный вопрос", "question")
        return (
            *self._per_player(after, text, lambda p: None if p.user_id == after.speaker_id else question),
            self.outgoing(audience.staff, text),
            self.panel_for(audience.hosts),
        )

    async def ask_question(self, user_id: int, text: str) -> Messages:
        _, after = await self._change(lambda state, _now: unpopular.ask_question(self.content, state, user_id, text))
        message = f"❓ <b>{name_of(after, user_id)} → {name_of(after, after.speaker_id)}:</b> {esc(text.strip())}"
        return await self._broadcast(after, message)

    # --- stage 5 and reveal ------------------------------------------------------

    async def submit_sentence_proposal(self, user_id: int, sentence_id: str, text: str) -> Messages:
        _, after = await self._change(
            lambda state, _now: final.submit_sentence_proposal(self.content, state, user_id, sentence_id, text)
        )
        prompt = self.content.sentence(sentence_id).prompt
        message = f"💬 <b>{name_of(after, user_id)}</b> предлагает:\n<b>{esc(prompt)}</b> {esc(text.strip())}"
        return await self._broadcast(after, message)

    async def submit_commitment(self, user_id: int, text: str) -> Messages:
        _, after = await self._change(lambda state, _now: final.submit_commitment(self.content, state, user_id, text))
        message = f"🤝 <b>{name_of(after, user_id)}:</b> {esc(self.content.commitment_prompt)} {esc(text.strip())}"
        return await self._broadcast(after, message)

    async def submit_reflection(self, user_id: int, text: str) -> Messages:
        _, after = await self._change(lambda state, _now: final.submit_reflection(self.content, state, user_id, text))
        return await self._broadcast(after, f"🪞 <b>{name_of(after, user_id)}:</b> {esc(text.strip())}")

    # --- timers ------------------------------------------------------------------

    async def timer_extend(self) -> Messages:
        minutes = self.content.timing.extend_minutes
        _, after = await self._change(lambda state, now: lifecycle.extend_timer(state, minutes, now))
        return await self._broadcast(after, f"⏱ Ведущий добавил {minutes} мин. {texts.timer_line(after, self.now())}")

    async def timer_stop(self) -> Messages:
        _, after = await self._change(lambda state, _now: lifecycle.stop_timer(state))
        return await self._broadcast(after, "⏹ Таймер остановлен.")

    async def timer_tick(self, timer_id: int, deadline: datetime, is_warning: bool) -> Messages:
        def tick(state: GameState, _now: datetime) -> tuple[GameState, str | None]:
            # Checked under the lock: the host may have extended or stopped this timer meanwhile.
            if state.timer is None or state.timer.id != timer_id or state.timer.deadline != deadline:
                return state, None
            label = state.timer.label
            if is_warning:
                return lifecycle.mark_timer_warned(state, timer_id), label
            return lifecycle.expire_timer(state, timer_id), label

        try:
            _, after, label = await self._apply(tick)
        except GameError:
            return ()
        if label is None:
            return ()
        if is_warning:
            minutes = self.content.timing.warning_minutes
            return await self._broadcast(after, f"⏳ <b>{esc(label)}</b>: осталась {minutes} мин.")
        return await self._broadcast(after, f"⌛ <b>{esc(label)}</b>: время вышло!", panel=True)

    # --- reports -----------------------------------------------------------------

    def report_for(self, user_ids: tuple[int, ...]) -> Outgoing:
        state = self._state
        if state is None:
            raise GameError("Игр ещё не было — отчёт пуст.")
        report = build_report(self.content, state).encode("utf-8")
        filename = f"support-2030-game-{state.id}.md"
        return self.outgoing(user_ids, "📄 Отчёт по игре", document=(filename, report))
