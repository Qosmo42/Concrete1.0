"""Player actions: secret card, proposals, votes, veto, questions and commitments."""

from collections.abc import Callable

from aiogram import F, Router
from aiogram.filters import Command
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, Message

from support_game.bot import keyboards as kb
from support_game.bot import texts
from support_game.bot.access import HasRole
from support_game.bot.callbacks import (
    OP_CANCEL,
    OP_SUBMIT,
    OP_TOGGLE,
    PURPOSE_PROPOSAL,
    VETO,
    PlayerCb,
    SelectCb,
    VoteCb,
)
from support_game.bot.forms import FormKind, start_form
from support_game.bot.handlers import _selection
from support_game.bot.handlers._run import drop_markup, run_callback
from support_game.bot.outgoing import Deliverer
from support_game.bot.service import GameService, Messages
from support_game.content.models import GameContent
from support_game.game.budget import ids_from_mask, validate_selection
from support_game.game.events import current_event_card
from support_game.game.models import Ballot, GameError, GameState, Player, Stage
from support_game.team.models import Member, Role

router = Router(name="player")
router.message.filter(HasRole(Role.PLAYER))
router.callback_query.filter(HasRole(Role.PLAYER))

FormSpec = tuple[FormKind, list[str], dict[str, str]]
FormBuilder = Callable[[GameContent, GameState, Player, str], FormSpec]


def _player(service: GameService, member: Member) -> tuple[GameState, Player]:
    state = service.active()
    return state, state.require_player(member.user_id or 0)


def _require(state: GameState, *stages: Stage) -> None:
    if state.stage not in stages:
        raise GameError("Это действие недоступно на текущем этапе игры.")


def _event_form(content: GameContent, state: GameState, _player: Player, _arg: str) -> FormSpec:
    _require(state, Stage.EVENTS)
    event = current_event_card(content, state)
    if event is None:
        raise GameError("Ведущий ещё не открыл событие.")
    prompts = [
        f"✍️ <b>{event.label}</b>\n❓ {texts.esc(event.question)}\n\n⚡ Ваше оперативное решение:",
        "🧭 Что нужно изменить в долгосрочной стратегии?",
    ]
    return FormKind.EVENT_PROPOSAL, prompts, {}


def _unpopular_form(content: GameContent, state: GameState, _player: Player, _arg: str) -> FormSpec:
    _require(state, Stage.UNPOPULAR)
    examples = "\n".join(f"• {texts.esc(example)}" for example in content.unpopular_examples)
    prompt = (
        "🧠 Назовите изменение, которое объективно необходимо, но которое могут воспринять негативно.\n"
        f"\n<b>Примеры:</b>\n{examples}\n\nВаше решение:"
    )
    return FormKind.UNPOPULAR, [prompt], {}


def _question_form(_content: GameContent, state: GameState, player: Player, _arg: str) -> FormSpec:
    _require(state, Stage.UNPOPULAR)
    if state.speaker_id is None or state.speaker_id == player.user_id:
        raise GameError("Сейчас нельзя задать вопрос.")
    return FormKind.QUESTION, [f"❓ Ваш неудобный вопрос для {texts.name_of(state, state.speaker_id)}:"], {}


def _sentence_form(content: GameContent, state: GameState, _player: Player, arg: str) -> FormSpec:
    _require(state, Stage.STRATEGY)
    try:
        sentence = content.sentence(arg)
    except KeyError as exc:
        raise GameError("Такого пункта стратегии нет.") from exc
    prompt = f"💬 <b>{texts.esc(sentence.prompt)}</b>\n<i>{texts.esc(sentence.hint)}</i>\n\nВаша формулировка:"
    return FormKind.SENTENCE_PROPOSAL, [prompt], {"sentence_id": sentence.id}


def _commitment_form(content: GameContent, state: GameState, _player: Player, _arg: str) -> FormSpec:
    _require(state, Stage.STRATEGY, Stage.REVEAL)
    return FormKind.COMMITMENT, [f"🤝 <b>{texts.esc(content.commitment_prompt)}</b>"], {}


def _reflection_form(_content: GameContent, state: GameState, _player: Player, _arg: str) -> FormSpec:
    _require(state, Stage.REVEAL)
    return FormKind.REFLECTION, ["🪞 Расскажите, что вы делали для достижения своей скрытой цели:"], {}


FORMS: dict[str, FormBuilder] = {
    "event": _event_form,
    "unpopular": _unpopular_form,
    "question": _question_form,
    "sentence": _sentence_form,
    "commit": _commitment_form,
    "reflect": _reflection_form,
}


@router.message(Command("actions"))
@router.message(F.text == kb.BTN_ACTIONS)
async def actions(message: Message, member: Member, service: GameService) -> None:
    try:
        state, player = _player(service, member)
    except GameError as exc:
        await message.answer(f"⚠️ {texts.esc(exc)}")
        return
    text = (
        f"📝 <b>Ваши действия</b>\nЭтап: <b>{texts.stage_title(service.content, state.stage)}</b>\n"
        f"{texts.timer_line(state, service.now())}"
    )
    await message.answer(
        texts.game_message(service.id, text),
        reply_markup=kb.for_game(service.id, kb.player_actions(service.content, state, player)),
    )


@router.message(Command("card"))
@router.message(F.text == kb.BTN_CARD)
async def card(message: Message, member: Member, service: GameService) -> None:
    try:
        _, player = _player(service, member)
    except GameError as exc:
        await message.answer(f"⚠️ {texts.esc(exc)}")
        return
    await message.answer(texts.game_message(service.id, texts.role_card(service.content, player)))


@router.callback_query(PlayerCb.filter(F.action == "card"))
async def card_button(callback: CallbackQuery, member: Member, service: GameService) -> None:
    try:
        _, player = _player(service, member)
    except GameError as exc:
        await callback.answer(str(exc), show_alert=True)
        return
    await callback.answer()
    if isinstance(callback.message, Message):
        await callback.message.answer(texts.game_message(service.id, texts.role_card(service.content, player)))


@router.callback_query(PlayerCb.filter(F.action == "seen"))
async def card_seen(callback: CallbackQuery, member: Member, service: GameService, deliverer: Deliverer) -> None:
    if await run_callback(
        callback, deliverer, lambda: service.card_seen(member.user_id or 0), "Отлично, удачной игры!"
    ):
        await drop_markup(callback)


@router.callback_query(PlayerCb.filter(F.action == "vote"))
async def show_vote(callback: CallbackQuery, member: Member, service: GameService, deliverer: Deliverer) -> None:
    async def build() -> Messages:
        return (service.vote_card_for(member.user_id or 0),)

    await run_callback(callback, deliverer, build)


@router.callback_query(PlayerCb.filter(F.action == "propose"))
async def propose(callback: CallbackQuery, member: Member, service: GameService) -> None:
    try:
        state, player = _player(service, member)
        _require(state, Stage.BUDGET)
    except GameError as exc:
        await callback.answer(str(exc), show_alert=True)
        return
    await callback.answer()
    previous = next((p.project_ids for p in state.budget_proposals if p.user_id == player.user_id), ())
    if isinstance(callback.message, Message):
        title = "🧮 <b>Ваша инвестиционная стратегия</b>"
        await _selection.show_picker(callback.message, service, PURPOSE_PROPOSAL, previous, title)


@router.callback_query(PlayerCb.filter(F.action.in_(FORMS.keys())))
async def open_form(
    callback: CallbackQuery, callback_data: PlayerCb, member: Member, service: GameService, state: FSMContext
) -> None:
    try:
        game, player = _player(service, member)
        kind, prompts, ctx = FORMS[callback_data.action](service.content, game, player, callback_data.arg)
    except GameError as exc:
        await callback.answer(str(exc), show_alert=True)
        return
    await callback.answer()
    if isinstance(callback.message, Message):
        await start_form(callback.message, state, service.id, kind, prompts, ctx=ctx)


@router.callback_query(SelectCb.filter(F.purpose == PURPOSE_PROPOSAL))
async def proposal_selection(
    callback: CallbackQuery, callback_data: SelectCb, member: Member, service: GameService, state: FSMContext
) -> None:
    if callback_data.op == OP_TOGGLE:
        await _selection.toggle(callback, callback_data, service)
        return
    if callback_data.op == OP_CANCEL:
        await _selection.close(callback)
        return
    if callback_data.op != OP_SUBMIT:
        await callback.answer()
        return
    try:
        game, _ = _player(service, member)
        _require(game, Stage.BUDGET)
        validate_selection(service.content, game, ids_from_mask(service.content, callback_data.mask))
    except GameError as exc:
        await callback.answer(str(exc), show_alert=True)
        return
    await callback.answer()
    await drop_markup(callback)
    if isinstance(callback.message, Message):
        await start_form(
            callback.message,
            state,
            service.id,
            FormKind.BUDGET_ARGUMENT,
            ["🗣 Коротко аргументируйте своё предложение — его увидят все (или нажмите «Пропустить»):"],
            ctx={"mask": callback_data.mask},
            skippable=True,
        )


@router.callback_query(VoteCb.filter(F.choice.in_({Ballot.YES.value, Ballot.NO.value})))
async def ballot(
    callback: CallbackQuery, callback_data: VoteCb, member: Member, service: GameService, deliverer: Deliverer
) -> None:
    choice = Ballot(callback_data.choice)
    await run_callback(
        callback,
        deliverer,
        lambda: service.cast_ballot(member.user_id or 0, callback_data.vote_id, choice),
        "Голос учтён: " + ("✅ за" if choice is Ballot.YES else "❌ против"),
    )


@router.callback_query(VoteCb.filter(F.choice == VETO))
async def veto(
    callback: CallbackQuery, callback_data: VoteCb, member: Member, service: GameService, state: FSMContext
) -> None:
    try:
        service.ensure_can_veto(member.user_id or 0, callback_data.vote_id)
    except GameError as exc:
        await callback.answer(str(exc), show_alert=True)
        return
    await callback.answer()
    if isinstance(callback.message, Message):
        await start_form(
            callback.message,
            state,
            service.id,
            FormKind.VETO,
            ["⛔ Вы используете единственное право вето в игре.\nОбязательно предложите альтернативу:"],
            ctx={"vote_id": callback_data.vote_id},
        )
