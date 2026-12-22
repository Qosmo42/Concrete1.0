"""Host controls: stage flow, team decisions, black swans, surprises, timers and reports."""

from collections.abc import Awaitable, Callable

from aiogram import F, Router
from aiogram.filters import Command
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, Message

from support_game.bot import keyboards as kb
from support_game.bot import texts
from support_game.bot.access import HasRole
from support_game.bot.callbacks import (
    CUSTOM_SURPRISE,
    OP_CANCEL,
    OP_SUBMIT,
    OP_TOGGLE,
    PURPOSE_STRATEGY,
    AdjustCb,
    ConfirmCb,
    HostCb,
    SelectCb,
    SurpriseCb,
)
from support_game.bot.forms import FormKind, start_form
from support_game.bot.handlers import _selection
from support_game.bot.handlers._run import drop_markup, run_callback
from support_game.bot.outgoing import Deliverer
from support_game.bot.service import GameService, Messages
from support_game.game.events import current_event_card
from support_game.game.models import GameError, GameState
from support_game.team.models import Member, Role

router = Router(name="host")
router.message.filter(HasRole(Role.HOST))
router.callback_query.filter(HasRole(Role.HOST))

ServiceAction = Callable[[GameService], Awaitable[Messages]]
SIMPLE_ACTIONS: dict[str, ServiceAction] = {
    "start": lambda s: s.start_game(),
    "event": lambda s: s.open_next_event(),
    "speaker": lambda s: s.next_speaker(),
    "vote_close": lambda s: s.close_vote(),
    "vote_cancel": lambda s: s.cancel_vote(),
    "timer_plus": lambda s: s.timer_extend(),
    "timer_stop": lambda s: s.timer_stop(),
}
CONFIRMED_ACTIONS: dict[str, ServiceAction] = {
    "next": lambda s: s.advance(),
    "abort": lambda s: s.abort(),
}


def _uid(member: Member) -> tuple[int, ...]:
    return (member.user_id,) if member.user_id is not None else ()


def _message(callback: CallbackQuery) -> Message | None:
    return callback.message if isinstance(callback.message, Message) else None


@router.message(Command("panel"))
@router.message(F.text == kb.BTN_PANEL)
async def panel(message: Message, member: Member, service: GameService, deliverer: Deliverer) -> None:
    await deliverer.deliver((service.panel_for(_uid(member)),))


@router.message(Command("report"))
async def report(message: Message, member: Member, service: GameService, deliverer: Deliverer) -> None:
    try:
        outgoing = service.report_for(_uid(member))
    except GameError as exc:
        await message.answer(f"⚠️ {texts.esc(exc)}")
        return
    await deliverer.deliver((outgoing,))


@router.message(Command("abort"))
async def abort(message: Message, service: GameService) -> None:
    await message.answer(
        f"🛑 Прервать игру №{service.id}? Отчёт сохранится.",
        reply_markup=kb.for_game(service.id, kb.confirm("abort", "Да, прервать")),
    )


@router.callback_query(HostCb.filter(F.action.in_(SIMPLE_ACTIONS.keys())))
async def simple_action(
    callback: CallbackQuery, callback_data: HostCb, service: GameService, deliverer: Deliverer
) -> None:
    await run_callback(callback, deliverer, lambda: SIMPLE_ACTIONS[callback_data.action](service))


@router.callback_query(ConfirmCb.filter(F.action.in_(CONFIRMED_ACTIONS.keys())))
async def confirmed_action(
    callback: CallbackQuery, callback_data: ConfirmCb, service: GameService, deliverer: Deliverer
) -> None:
    if await run_callback(callback, deliverer, lambda: CONFIRMED_ACTIONS[callback_data.action](service)):
        await drop_markup(callback)


@router.callback_query(HostCb.filter(F.action == "panel"))
async def refresh_panel(callback: CallbackQuery, member: Member, service: GameService, deliverer: Deliverer) -> None:
    await callback.answer()
    await deliverer.deliver((service.panel_for(_uid(member)),))


@router.callback_query(HostCb.filter(F.action == "report"))
async def report_button(callback: CallbackQuery, member: Member, service: GameService, deliverer: Deliverer) -> None:
    async def build() -> Messages:
        return (service.report_for(_uid(member)),)

    await run_callback(callback, deliverer, build)


@router.callback_query(HostCb.filter(F.action == "ask_next"))
async def ask_next(callback: CallbackQuery, service: GameService) -> None:
    await callback.answer()
    if message := _message(callback):
        await message.answer(
            f"Игра №{service.id}. Перейти к следующему этапу?",
            reply_markup=kb.for_game(service.id, kb.confirm("next", "Да, дальше")),
        )


@router.callback_query(HostCb.filter(F.action == "strategy"))
async def strategy_picker(callback: CallbackQuery, service: GameService) -> None:
    try:
        game = service.active()
    except GameError as exc:
        await callback.answer(str(exc), show_alert=True)
        return
    await callback.answer()
    if message := _message(callback):
        initial = game.strategy if game.strategy_adopted else ()
        await _selection.show_picker(message, service, PURPOSE_STRATEGY, initial, "🧩 <b>Общая стратегия команды</b>")


@router.callback_query(HostCb.filter(F.action == "decision"))
async def event_decision(callback: CallbackQuery, service: GameService, state: FSMContext) -> None:
    try:
        game = service.active()
        event = current_event_card(service.content, game)
        if event is None or game.current_event is None:
            raise GameError("Сначала откройте событие.")
    except GameError as exc:
        await callback.answer(str(exc), show_alert=True)
        return
    await callback.answer()
    proposals = (
        "\n".join(
            f"• {texts.name_of(game, p.user_id)}: {texts.esc(p.operational)} / {texts.esc(p.long_term)}"
            for p in game.current_event.proposals
        )
        or "предложений пока нет"
    )
    if message := _message(callback):
        await start_form(
            message,
            state,
            service.id,
            FormKind.EVENT_DECISION,
            [
                f"📝 <b>Решение команды по событию {event.label}</b>\nПредложения участников:\n{proposals}\n\n"
                "⚡ Введите оперативное решение, о котором договорилась команда:",
                "🧭 Какие изменения вносим в долгосрочную стратегию?",
            ],
        )


@router.callback_query(HostCb.filter(F.action == "sentence"))
async def sentence_decision(
    callback: CallbackQuery, callback_data: HostCb, service: GameService, state: FSMContext
) -> None:
    try:
        game = service.active()
        sentence = service.content.sentence(callback_data.arg)
    except (GameError, KeyError):
        await callback.answer("Пункт недоступен.", show_alert=True)
        return
    await callback.answer()
    if message := _message(callback):
        header = _sentence_header(game, sentence.id, sentence.prompt, sentence.hint)
        await start_form(
            message,
            state,
            service.id,
            FormKind.SENTENCE_DECISION,
            [f"{header}\n\nВведите итоговую формулировку:"],
            ctx={"sentence_id": sentence.id},
        )


def _sentence_header(game: GameState, sentence_id: str, prompt: str, hint: str) -> str:
    proposals = (
        "\n".join(
            f"• {texts.name_of(game, p.user_id)}: {texts.esc(p.text)}"
            for p in game.sentence_proposals
            if p.sentence_id == sentence_id
        )
        or "предложений пока нет"
    )
    return f"📝 <b>{texts.esc(prompt)}</b>\n<i>{texts.esc(hint)}</i>\n\nПредложения участников:\n{proposals}"


@router.callback_query(HostCb.filter(F.action == "surprise"))
async def surprise_menu(callback: CallbackQuery, service: GameService) -> None:
    await callback.answer()
    if message := _message(callback):
        await message.answer(
            f"⚡ Игра №{service.id}. Какую вводную объявить?",
            reply_markup=kb.for_game(service.id, kb.surprises(service.content)),
        )


@router.callback_query(HostCb.filter(F.action == "adjust"))
async def adjust_menu(callback: CallbackQuery, service: GameService) -> None:
    try:
        game = service.active()
    except GameError as exc:
        await callback.answer(str(exc), show_alert=True)
        return
    await callback.answer()
    if message := _message(callback):
        await message.answer(
            texts.game_message(
                service.id, f"⚖️ Оцените последствия решения команды.\n\n{texts.metrics_block(service.content, game)}"
            ),
            reply_markup=kb.for_game(service.id, kb.adjust(service.content)),
        )


@router.callback_query(SurpriseCb.filter())
async def surprise(
    callback: CallbackQuery, callback_data: SurpriseCb, service: GameService, deliverer: Deliverer, state: FSMContext
) -> None:
    if callback_data.surprise_id != CUSTOM_SURPRISE:
        await run_callback(callback, deliverer, lambda: service.apply_surprise(callback_data.surprise_id))
        return
    await callback.answer()
    if message := _message(callback):
        await start_form(message, state, service.id, FormKind.ANNOUNCE, ["✏️ Текст вводной для команды:"])


@router.callback_query(AdjustCb.filter())
async def adjust(callback: CallbackQuery, callback_data: AdjustCb, service: GameService, deliverer: Deliverer) -> None:
    await run_callback(callback, deliverer, lambda: service.adjust(callback_data.metric, callback_data.delta), "Учтено")


@router.callback_query(SelectCb.filter(F.purpose == PURPOSE_STRATEGY))
async def strategy_selection(
    callback: CallbackQuery, callback_data: SelectCb, service: GameService, deliverer: Deliverer
) -> None:
    if callback_data.op == OP_TOGGLE:
        await _selection.toggle(callback, callback_data, service)
    elif callback_data.op == OP_SUBMIT:
        if await run_callback(callback, deliverer, lambda: service.open_strategy_vote(callback_data.mask)):
            await drop_markup(callback)
    elif callback_data.op == OP_CANCEL:
        await _selection.close(callback)
