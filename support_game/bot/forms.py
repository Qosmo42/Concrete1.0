"""Multi-step text input (FSM): the bot asks one or more questions and hands the answers to the service."""

from collections.abc import Awaitable, Callable, Sequence
from enum import StrEnum
from typing import Any
from uuid import uuid4

from aiogram import F, Router
from aiogram.filters import Command
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import CallbackQuery, Message

from support_game.bot import keyboards as kb
from support_game.bot.callbacks import FormCb
from support_game.bot.handlers._run import drop_markup
from support_game.bot.outgoing import Deliverer, split_text
from support_game.bot.service import GameService, Messages
from support_game.bot.texts import esc, game_message
from support_game.game.models import GameError
from support_game.team.models import Member, Role

router = Router(name="forms")


class FormStates(StatesGroup):
    answer = State()


class FormKind(StrEnum):
    BUDGET_ARGUMENT = "budget_argument"
    EVENT_PROPOSAL = "event_proposal"
    EVENT_DECISION = "event_decision"
    UNPOPULAR = "unpopular"
    QUESTION = "question"
    SENTENCE_PROPOSAL = "sentence_proposal"
    SENTENCE_DECISION = "sentence_decision"
    COMMITMENT = "commitment"
    REFLECTION = "reflection"
    VETO = "veto"
    ANNOUNCE = "announce"


HOST_FORMS = frozenset({FormKind.EVENT_DECISION, FormKind.SENTENCE_DECISION, FormKind.ANNOUNCE})
Completion = Callable[[GameService, Member, dict[str, Any], list[str]], Awaitable[Messages]]

COMPLETIONS: dict[FormKind, Completion] = {
    FormKind.BUDGET_ARGUMENT: lambda s, m, ctx, a: s.submit_budget_proposal(m.user_id, int(ctx["mask"]), a[0]),
    FormKind.EVENT_PROPOSAL: lambda s, m, ctx, a: s.submit_event_proposal(m.user_id, a[0], a[1]),
    FormKind.EVENT_DECISION: lambda s, m, ctx, a: s.open_event_vote(a[0], a[1]),
    FormKind.UNPOPULAR: lambda s, m, ctx, a: s.submit_unpopular(m.user_id, a[0]),
    FormKind.QUESTION: lambda s, m, ctx, a: s.ask_question(m.user_id, a[0]),
    FormKind.SENTENCE_PROPOSAL: lambda s, m, ctx, a: s.submit_sentence_proposal(m.user_id, ctx["sentence_id"], a[0]),
    FormKind.SENTENCE_DECISION: lambda s, m, ctx, a: s.open_sentence_vote(ctx["sentence_id"], a[0]),
    FormKind.COMMITMENT: lambda s, m, ctx, a: s.submit_commitment(m.user_id, a[0]),
    FormKind.REFLECTION: lambda s, m, ctx, a: s.submit_reflection(m.user_id, a[0]),
    FormKind.VETO: lambda s, m, ctx, a: s.veto(m.user_id, int(ctx["vote_id"]), a[0]),
    FormKind.ANNOUNCE: lambda s, m, ctx, a: s.announce(a[0]),
}


async def start_form(
    message: Message,
    fsm: FSMContext,
    game_id: int,
    kind: FormKind,
    prompts: Sequence[str],
    *,
    ctx: dict[str, Any] | None = None,
    skippable: bool = False,
) -> None:
    token = uuid4().hex[:12]
    await fsm.set_data(
        {
            "kind": kind.value,
            "prompts": list(prompts),
            "answers": [],
            "ctx": ctx or {},
            "skippable": skippable,
            "game_id": game_id,
            "token": token,
        }
    )
    await fsm.set_state(FormStates.answer)
    await _ask(message, prompts[0], skippable, game_id, token)


async def _ask(message: Message, prompt: str, skippable: bool, game_id: int, token: str) -> None:
    # Host prompts embed every player's proposal and can exceed Telegram's message limit.
    chunks = split_text(game_message(game_id, prompt))
    for chunk in chunks[:-1]:
        await message.answer(chunk)
    await message.answer(chunks[-1], reply_markup=kb.for_game(game_id, kb.form_controls(skippable, token)))


def _matches(data: dict[str, Any], service: GameService, callback_data: FormCb) -> bool:
    return data.get("game_id") == service.id and data.get("token") == callback_data.token


@router.message(Command("cancel"))
async def cancel_command(message: Message, state: FSMContext) -> None:
    await state.clear()
    await message.answer("Ввод отменён.")


@router.callback_query(FormCb.filter(F.action == "cancel"))
async def cancel_button(
    callback: CallbackQuery, callback_data: FormCb, state: FSMContext, service: GameService
) -> None:
    if not _matches(await state.get_data(), service, callback_data):
        await callback.answer("Кнопка устарела.", show_alert=True)
        return
    await state.clear()
    await callback.answer("Отменено")
    await drop_markup(callback)


@router.callback_query(FormCb.filter(F.action == "skip"), FormStates.answer)
async def skip_button(
    callback: CallbackQuery,
    callback_data: FormCb,
    state: FSMContext,
    member: Member,
    service: GameService,
    deliverer: Deliverer,
) -> None:
    data = await state.get_data()
    if not _matches(data, service, callback_data) or not data.get("skippable"):
        await callback.answer("Кнопка устарела.", show_alert=True)
        return
    await callback.answer()
    if not isinstance(callback.message, Message):
        return
    await drop_markup(callback)
    await _accept(callback.message, state, data, "", member, service, deliverer)


@router.message(FormStates.answer, F.text & ~F.text.startswith("/") & ~F.text.in_(kb.MENU_BUTTONS))
async def text_answer(
    message: Message,
    state: FSMContext,
    deliverer: Deliverer,
    member: Member | None = None,
    service: GameService | None = None,
) -> None:
    data = await state.get_data()
    if member is None or service is None or data.get("game_id") != service.id:
        await state.clear()
        await message.answer("Эта форма больше недоступна. Откройте действие заново.")
        return
    text = (message.text or "").strip()
    limit = service.content.limits.max_text_length
    if not text or len(text) > limit:
        await message.answer(f"Ответ должен быть непустым и не длиннее {limit} символов. Попробуйте ещё раз.")
        return
    await _accept(message, state, data, text, member, service, deliverer)


@router.message(FormStates.answer)
async def non_text_answer(message: Message) -> None:
    await message.answer("Пришлите ответ текстом или нажмите «Отмена».")


async def _accept(
    message: Message,
    state: FSMContext,
    data: dict[str, Any],
    answer: str,
    member: Member,
    service: GameService,
    deliverer: Deliverer,
) -> None:
    answers = [*data["answers"], answer]
    prompts: list[str] = data["prompts"]
    if len(answers) < len(prompts):
        await state.update_data(answers=answers)
        await _ask(message, prompts[len(answers)], data["skippable"], service.id, data["token"])
        return

    await state.clear()
    kind = FormKind(data["kind"])
    role = Role.HOST if kind in HOST_FORMS else Role.PLAYER
    if not member.has(role):
        await message.answer("⛔ Это действие недоступно для вашей роли.")
        return
    try:
        messages = await COMPLETIONS[kind](service, member, data["ctx"], answers)
    except GameError as exc:
        await message.answer(f"⚠️ {esc(exc)}")
        return
    await deliverer.deliver(messages)
