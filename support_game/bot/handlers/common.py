"""Game lobby, selection and commands available to all users."""

from aiogram import F, Router
from aiogram.filters import Command, CommandStart
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message

from support_game.bot import keyboards as kb
from support_game.bot import texts
from support_game.bot.callbacks import SessionCb
from support_game.bot.outgoing import Deliverer
from support_game.bot.service import GameService
from support_game.bot.sessions import Sessions
from support_game.team.models import roles_title

router = Router(name="common")
PAGE_SIZE = 8


@router.message(CommandStart())
async def start(message: Message, sessions: Sessions, state: FSMContext, deliverer: Deliverer) -> None:
    await state.clear()
    user_id = message.from_user.id
    await sessions.teams.register(user_id)
    game_id = await sessions.selected(user_id)
    if game_id is None:
        await message.answer(
            f"👋 «{texts.esc(sessions.content.title)}»\n"
            "Создайте игру или передайте ведущему ваш Telegram User ID "
            f"<code>{user_id}</code>.",
            reply_markup=kb.main_menu(None),
        )
        return
    await _show_game(message, sessions, game_id, user_id, deliverer)


def _game_button(text: str, action: str, value: int) -> InlineKeyboardButton:
    return InlineKeyboardButton(text=text, callback_data=SessionCb(action=action, value=value).pack())


async def _show_games(message: Message, sessions: Sessions, user_id: int, page: int = 0) -> None:
    game_ids = await sessions.teams.game_ids(user_id)
    if not game_ids:
        await message.answer("У вас пока нет игр. Создайте игру или передайте ведущему свой ID через /id.")
        return
    page = max(0, min(page, (len(game_ids) - 1) // PAGE_SIZE))
    first = page * PAGE_SIZE
    selected = await sessions.selected(user_id)
    rows = []
    for game_id in game_ids[first : first + PAGE_SIZE]:
        member = await sessions.member(game_id, user_id)
        if member is None:
            continue
        service = await sessions.get(game_id)
        mark = "✓ " if game_id == selected else ""
        label = f"{mark}Игра №{game_id} · {service.status} · {roles_title(member.roles)}"
        rows.append([_game_button(label, "open", game_id)])
    navigation = []
    if page:
        navigation.append(_game_button("← Назад", "page", page - 1))
    if first + PAGE_SIZE < len(game_ids):
        navigation.append(_game_button("Далее →", "page", page + 1))
    if navigation:
        rows.append(navigation)
    await message.answer("🎲 <b>Мои игры</b>", reply_markup=InlineKeyboardMarkup(inline_keyboard=rows))


@router.message(Command("games"))
@router.message(F.text == kb.BTN_GAMES)
async def games(message: Message, sessions: Sessions) -> None:
    await _show_games(message, sessions, message.from_user.id)


@router.callback_query(SessionCb.filter(F.action == "page"))
async def games_page(callback: CallbackQuery, callback_data: SessionCb, sessions: Sessions) -> None:
    await callback.answer()
    if isinstance(callback.message, Message):
        await _show_games(callback.message, sessions, callback.from_user.id, callback_data.value)


@router.callback_query(SessionCb.filter(F.action == "open"))
async def select_game(
    callback: CallbackQuery, callback_data: SessionCb, sessions: Sessions, state: FSMContext, deliverer: Deliverer
) -> None:
    game_id, user_id = callback_data.value, callback.from_user.id
    if not isinstance(callback.message, Message) or not 0 < game_id < 1 << 63:
        await callback.answer("Игра недоступна.", show_alert=True)
        return
    if not await sessions.member(game_id, user_id):
        await callback.answer("У вас нет доступа к этой игре.", show_alert=True)
        return
    await sessions.teams.select(user_id, game_id)
    await state.clear()
    await callback.answer()
    await _show_game(callback.message, sessions, game_id, user_id, deliverer)


async def _show_game(message: Message, sessions: Sessions, game_id: int, user_id: int, deliverer: Deliverer) -> None:
    member = await sessions.member(game_id, user_id)
    if member is None:
        await message.answer("У вас нет доступа к этой игре.")
        return
    service = await sessions.get(game_id)
    await message.answer(
        f"🎲 <b>Игра №{game_id}</b> · {service.status}\n{texts.esc(member.name)} — {roles_title(member.roles)}",
        reply_markup=kb.main_menu(member),
    )
    if member.is_host:
        await deliverer.deliver((service.panel_for((user_id,)),))


@router.message(Command("id"))
async def user_id(message: Message) -> None:
    await message.answer(f"Ваш Telegram User ID: <code>{message.from_user.id}</code>")


@router.message(Command("help"))
@router.message(F.text == kb.BTN_RULES)
async def rules(message: Message, sessions: Sessions) -> None:
    await message.answer(
        f"{texts.rules_text(sessions.content)}\n\n"
        "/newgame — создать новую игру\n/games — выбрать игру\n/id — мой Telegram User ID\n"
        "/cancel — отменить ввод\n/abort — прервать игру (ведущий)"
    )


@router.message(Command("status"))
@router.message(F.text == kb.BTN_STATUS)
async def status(message: Message, service: GameService | None = None) -> None:
    if service is None:
        await message.answer("Выберите игру через /games или создайте её через /newgame.")
        return
    text = (
        "Ведущий собирает команду."
        if service.state is None
        else texts.status_text(service.content, service.state, service.now())
    )
    await message.answer(texts.game_message(service.id, text))
