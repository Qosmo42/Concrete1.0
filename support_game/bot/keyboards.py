"""Inline and reply keyboards."""

from aiogram.filters.callback_data import CallbackData
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, KeyboardButton, ReplyKeyboardMarkup

from support_game.bot.callbacks import (
    CUSTOM_SURPRISE,
    OP_CANCEL,
    OP_SUBMIT,
    OP_TOGGLE,
    PURPOSE_PROPOSAL,
    VETO,
    AdjustCb,
    ConfirmCb,
    FormCb,
    HostCb,
    PlayerCb,
    SelectCb,
    SurpriseCb,
    TeamCb,
    VoteCb,
)
from support_game.content.models import GameContent
from support_game.game.budget import ids_from_mask, selection_cost
from support_game.game.events import next_event
from support_game.game.models import Ballot, GameState, Player, Stage, Vote, text_of
from support_game.game.unpopular import entry_of
from support_game.team.models import MemberSpec

BTN_PANEL = "🎛 Панель ведущего"
BTN_TEAM = "👥 Команда"
BTN_ACTIONS = "📝 Мои действия"
BTN_CARD = "🃏 Моя карта"
BTN_STATUS = "📊 Статус"
BTN_RULES = "📖 Правила"
BTN_NEW_GAME = "➕ Создать новую игру"
BTN_GAMES = "🎲 Мои игры"
MENU_BUTTONS = (BTN_PANEL, BTN_TEAM, BTN_ACTIONS, BTN_CARD, BTN_STATUS, BTN_RULES, BTN_NEW_GAME, BTN_GAMES)
NEXT_STAGE_LABELS = {
    Stage.ROLES: "▶️ К этапу 2: бюджет",
    Stage.BUDGET: "▶️ К этапу 3: «чёрные лебеди»",
    Stage.EVENTS: "▶️ К этапу 4: непопулярное решение",
    Stage.UNPOPULAR: "▶️ К этапу 5: стратегия",
    Stage.STRATEGY: "▶️ Раскрыть скрытые цели",
    Stage.REVEAL: "🏁 Завершить игру и выдать отчёт",
}


def _button(text: str, data: CallbackData) -> InlineKeyboardButton:
    return InlineKeyboardButton(text=text, callback_data=data.pack())


def _markup(rows: list[list[InlineKeyboardButton]]) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=[row for row in rows if row])


def main_menu(member: MemberSpec | None) -> ReplyKeyboardMarkup:
    rows: list[list[KeyboardButton]] = []
    if member and member.is_host:
        rows.append([KeyboardButton(text=BTN_PANEL), KeyboardButton(text=BTN_TEAM)])
    if member and member.is_player:
        rows.append([KeyboardButton(text=BTN_ACTIONS), KeyboardButton(text=BTN_CARD)])
    rows.append([KeyboardButton(text=BTN_GAMES), KeyboardButton(text=BTN_NEW_GAME)])
    rows.append([KeyboardButton(text=BTN_STATUS), KeyboardButton(text=BTN_RULES)])
    return ReplyKeyboardMarkup(keyboard=rows, resize_keyboard=True, is_persistent=True)


def host_panel(content: GameContent, state: GameState | None) -> InlineKeyboardMarkup:
    if state is None or state.is_finished:
        if state is None:
            return _markup(
                [
                    [_button("➕ Добавить участника", TeamCb(action="add"))],
                    [_button("🚀 Запустить игру", HostCb(action="start"))],
                ]
            )
        return _markup([[_button("📄 Отчёт по игре", HostCb(action="report"))]])

    rows = _stage_rows(content, state)
    if state.vote is not None:
        rows.append(
            [
                _button("🗳 Подвести итог", HostCb(action="vote_close")),
                _button("✖️ Отменить голосование", HostCb(action="vote_cancel")),
            ]
        )
    else:
        rows.append([_button(NEXT_STAGE_LABELS[state.stage], HostCb(action="ask_next"))])
    rows.append([_button("⚡ Вводная", HostCb(action="surprise")), _button("⚖️ Показатели", HostCb(action="adjust"))])
    timer_row = [_button(f"➕ {content.timing.extend_minutes} мин", HostCb(action="timer_plus"))]
    if state.timer is not None:
        timer_row.append(_button("⏹ Стоп таймер", HostCb(action="timer_stop")))
    rows.append(timer_row)
    rows.append([_button("🔄 Обновить", HostCb(action="panel")), _button("📄 Отчёт", HostCb(action="report"))])
    return _markup(rows)


def _stage_rows(content: GameContent, state: GameState) -> list[list[InlineKeyboardButton]]:
    if state.vote is not None:
        return []
    match state.stage:
        case Stage.BUDGET:
            return [[_button("🧩 Собрать общую стратегию", HostCb(action="strategy"))]]
        case Stage.EVENTS:
            rows = []
            upcoming = next_event(content, state)
            if upcoming is not None:
                label = f"💣 Открыть событие {len(state.events) + 1}/{len(content.events)}: {upcoming.title}"
                rows.append([_button(label, HostCb(action="event"))])
            if state.current_event is not None:
                rows.append([_button("📝 Зафиксировать решение по событию", HostCb(action="decision"))])
            rows.append([_button("✂️ Пересмотреть стратегию", HostCb(action="strategy"))])
            return rows
        case Stage.UNPOPULAR:
            return [[_button("🎤 Следующий выступающий", HostCb(action="speaker"))]]
        case Stage.STRATEGY:
            return [
                [
                    _button(
                        f"{'✅' if state.sentence_text(s.id) else '📝'} {n}. {s.prompt}",
                        HostCb(action="sentence", arg=s.id),
                    )
                ]
                for n, s in enumerate(content.sentences, start=1)
            ]
        case _:
            return []


def player_actions(content: GameContent, state: GameState, player: Player) -> InlineKeyboardMarkup:
    rows: list[list[InlineKeyboardButton]] = []
    if state.vote is not None:
        rows.append([_button("🗳 К текущему голосованию", PlayerCb(action="vote"))])
    match state.stage:
        case Stage.ROLES if not player.card_seen:
            rows.append([_button("✅ Ознакомился с карточкой", PlayerCb(action="seen"))])
        case Stage.BUDGET:
            rows.append([_button("🧮 Собрать своё предложение", PlayerCb(action="propose"))])
        case Stage.EVENTS if state.current_event is not None:
            rows.append([_button("✍️ Предложить решение по событию", PlayerCb(action="event"))])
        case Stage.UNPOPULAR:
            entry = entry_of(state, player.user_id)
            if entry is None or not (entry.spoken or state.speaker_id == player.user_id):
                rows.append([_button("🧠 Моё непопулярное решение", PlayerCb(action="unpopular"))])
            if state.speaker_id is not None and state.speaker_id != player.user_id:
                rows.append([_button("❓ Задать неудобный вопрос", PlayerCb(action="question"))])
        case Stage.STRATEGY:
            rows.extend(
                [_button(f"💬 {n}. {s.prompt}", PlayerCb(action="sentence", arg=s.id))]
                for n, s in enumerate(content.sentences, start=1)
            )
            rows.append([_button(_commitment_label(content, state, player), PlayerCb(action="commit"))])
        case Stage.REVEAL:
            rows.append([_button("🪞 Как я добивался своей цели", PlayerCb(action="reflect"))])
            rows.append([_button(_commitment_label(content, state, player), PlayerCb(action="commit"))])
    rows.append([_button("🃏 Моя карточка", PlayerCb(action="card"))])
    return _markup(rows)


def _commitment_label(content: GameContent, state: GameState, player: Player) -> str:
    mark = "✅" if text_of(state.commitments, player.user_id) else "🤝"
    return f"{mark} {len(content.sentences) + 1}. {content.commitment_prompt}"


def card_ack() -> InlineKeyboardMarkup:
    return _markup([[_button("✅ Ознакомился", PlayerCb(action="seen"))]])


def single_action(text: str, action: str) -> InlineKeyboardMarkup:
    return _markup([[_button(text, PlayerCb(action=action))]])


def _selection_mark(project_id: str, chosen: set[str], banned: tuple[str, ...]) -> str:
    if project_id in banned:
        return "🚫"
    return "✅" if project_id in chosen else "▫️"


def selection(content: GameContent, state: GameState, purpose: str, mask: int) -> InlineKeyboardMarkup:
    chosen = set(ids_from_mask(content, mask))
    rows = []
    for index, project in enumerate(content.projects):
        mark = _selection_mark(project.id, chosen, state.banned_projects)
        data = SelectCb(purpose=purpose, mask=mask, op=OP_TOGGLE, index=index)
        rows.append([_button(f"{mark} {project.label} — {project.cost}", data)])
    cost = selection_cost(content, chosen)
    over = " ⚠️" if cost > state.budget_limit else ""
    submit = "📤 Отправить" if purpose == PURPOSE_PROPOSAL else "🗳 На голосование"
    rows.append(
        [
            _button(
                f"💰 {cost}/{state.budget_limit}{over} · {submit}", SelectCb(purpose=purpose, mask=mask, op=OP_SUBMIT)
            )
        ]
    )
    rows.append([_button("✖️ Закрыть", SelectCb(purpose=purpose, mask=mask, op=OP_CANCEL))])
    return _markup(rows)


def vote_buttons(vote: Vote, can_veto: bool) -> InlineKeyboardMarkup:
    rows = [
        [
            _button("✅ За", VoteCb(vote_id=vote.id, choice=Ballot.YES.value)),
            _button("❌ Против", VoteCb(vote_id=vote.id, choice=Ballot.NO.value)),
        ]
    ]
    if can_veto:
        rows.append([_button("⛔ Вето (с альтернативой)", VoteCb(vote_id=vote.id, choice=VETO))])
    return _markup(rows)


def adjust(content: GameContent) -> InlineKeyboardMarkup:
    step = content.adjustment_step
    rows = [
        [
            _button(f"{m.emoji} −{step}", AdjustCb(metric=m.id, delta=-step)),
            _button(f"{m.emoji} +{step}", AdjustCb(metric=m.id, delta=step)),
        ]
        for m in content.metrics
    ]
    return _markup(rows)


def surprises(content: GameContent) -> InlineKeyboardMarkup:
    rows = [[_button(s.label, SurpriseCb(surprise_id=s.id))] for s in content.surprises]
    rows.append([_button("✏️ Своя вводная", SurpriseCb(surprise_id=CUSTOM_SURPRISE))])
    return _markup(rows)


def confirm(action: str, question: str) -> InlineKeyboardMarkup:
    return _markup([[_button(f"✅ {question}", ConfirmCb(action=action)), _button("✖️ Нет", HostCb(action="panel"))]])


def form_controls(skippable: bool, token: str) -> InlineKeyboardMarkup:
    row = [_button("✖️ Отмена", FormCb(action="cancel", token=token))]
    if skippable:
        row.insert(0, _button("⏭ Пропустить", FormCb(action="skip", token=token)))
    return _markup([row])


def for_game(game_id: int, markup: InlineKeyboardMarkup | None) -> InlineKeyboardMarkup | None:
    if markup is None:
        return None
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                button.model_copy(update={"callback_data": f"{game_id}|{button.callback_data}"})
                if button.callback_data is not None
                else button
                for button in row
            ]
            for row in markup.inline_keyboard
        ]
    )
