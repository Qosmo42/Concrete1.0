"""Create a game and fill its draft roster in Telegram."""

from aiogram import F, Router
from aiogram.filters import Command, CommandObject
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import CallbackQuery, Message, MessageOriginUser
from pydantic import ValidationError

from support_game.bot import keyboards as kb
from support_game.bot import texts
from support_game.bot.access import HasRole
from support_game.bot.callbacks import TeamCb
from support_game.bot.outgoing import Deliverer, split_text
from support_game.bot.service import GameService
from support_game.bot.sessions import Sessions
from support_game.team.models import MAX_USER_ID, MemberSpec, Role, TeamError, parse_user_id

router = Router(name="team")
DRAFT_TOOLS = (
    "\n/team_remove ID — удалить участника\n/team_role ID игрок — назначить игроком\n"
    "/team_role ID наблюдатель — назначить наблюдателем"
)


class Setup(StatesGroup):
    host = State()
    contact = State()
    profile = State()


def parse_member(text: str, user_id: int, role: Role, default_name: str = "") -> MemberSpec:
    name, separator, position = text.partition("|")
    if not separator:
        raise TeamError("Введите имя и должность через |.")
    try:
        return MemberSpec(
            user_id=user_id, name=name.strip() or default_name, position=position, roles=frozenset({role})
        )
    except ValidationError as exc:
        raise TeamError("Укажите имя и должность. В каждом поле должно быть от 1 до 100 символов.") from exc


async def _show_team(message: Message, service: GameService, sessions: Sessions) -> None:
    members = await sessions.teams.members(service.id)
    lines = [f"👥 <b>Команда игры №{service.id}</b>", *(texts.member_line(m) for m in members)]
    markup = None
    if service.state is None:
        lines.append(DRAFT_TOOLS)
        markup = kb.for_game(service.id, kb.host_panel(service.content, None))
    chunks = split_text("\n".join(lines))
    for chunk in chunks[:-1]:
        await message.answer(chunk)
    await message.answer(chunks[-1], reply_markup=markup)


@router.message(Command("newgame"))
@router.message(F.text == kb.BTN_NEW_GAME)
async def new_game(message: Message, state: FSMContext) -> None:
    await state.clear()
    await state.set_state(Setup.host)
    await message.answer(
        "Вы будете ведущим новой игры. Введите <code>Имя | Должность</code>.\n"
        "Чтобы использовать имя из Telegram, введите <code>| Должность</code>. /cancel — отменить."
    )


@router.message(Setup.host, F.text & ~F.text.startswith("/") & ~F.text.in_(kb.MENU_BUTTONS))
async def create_game(message: Message, state: FSMContext, sessions: Sessions) -> None:
    user = message.from_user
    try:
        host = parse_member(message.text, user.id, Role.HOST, user.full_name)
    except TeamError as exc:
        await message.answer(f"⚠️ {texts.esc(exc)}")
        return
    service = await sessions.create(host)
    await state.clear()
    await message.answer(f"Игра №{service.id} создана. Добавьте участников команды.", reply_markup=kb.main_menu(host))
    await _show_team(message, service, sessions)


@router.message(Command("team"), HasRole(Role.HOST))
@router.message(F.text == kb.BTN_TEAM, HasRole(Role.HOST))
async def show_team(message: Message, service: GameService, sessions: Sessions) -> None:
    await _show_team(message, service, sessions)


@router.message(Command("team_add"), HasRole(Role.HOST))
async def add_command(message: Message, state: FSMContext, service: GameService) -> None:
    try:
        await _ask_contact(message, state, service)
    except TeamError as exc:
        await message.answer(f"⚠️ {texts.esc(exc)}")


@router.callback_query(TeamCb.filter(F.action == "add"), HasRole(Role.HOST))
async def add_button(callback: CallbackQuery, state: FSMContext, service: GameService) -> None:
    try:
        service.ensure_draft()
    except TeamError as exc:
        await callback.answer(str(exc), show_alert=True)
        return
    await callback.answer()
    if isinstance(callback.message, Message):
        await _ask_contact(callback.message, state, service)


async def _ask_contact(message: Message, state: FSMContext, service: GameService) -> None:
    service.ensure_draft()
    await state.set_data({"game_id": service.id})
    await state.set_state(Setup.contact)
    await message.answer(
        f"<b>Игра №{service.id}</b>\n"
        "Введите Telegram User ID участника или пришлите его карточку контакта. "
        "Свой ID участник может узнать в боте через /id.\n/cancel — отменить."
    )


def _contact_profile(message: Message) -> tuple[int, str]:
    if contact := message.contact:
        if contact.user_id is None:
            raise TeamError("В карточке нет Telegram User ID. Пришлите числовой ID участника.")
        return contact.user_id, " ".join(filter(None, (contact.first_name, contact.last_name)))
    if isinstance(message.forward_origin, MessageOriginUser):
        sender = message.forward_origin.sender_user
        if sender.is_bot:
            raise TeamError("Пришлите контакт участника.")
        return sender.id, sender.full_name
    return parse_user_id(message.text or ""), ""


@router.message(Setup.contact, ~(F.text.startswith("/") | F.text.in_(kb.MENU_BUTTONS)), HasRole(Role.HOST))
async def contact_answer(message: Message, state: FSMContext, service: GameService, sessions: Sessions) -> None:
    try:
        user_id, default_name = _contact_profile(message)
        if not 0 < user_id <= MAX_USER_ID:
            raise TeamError("Укажите корректный Telegram User ID.")
        if await sessions.member(service.id, user_id):
            raise TeamError("Этот Telegram User ID уже есть в команде.")
    except TeamError as exc:
        await message.answer(f"⚠️ {texts.esc(exc)}")
        return
    await state.update_data(user_id=user_id, default_name=default_name)
    await state.set_state(Setup.profile)
    hint = (
        f"\nЧтобы использовать имя «{texts.esc(default_name)}», введите <code>| Должность</code>."
        if default_name
        else ""
    )
    await message.answer(f"<b>Игра №{service.id}</b>\nВведите <code>Имя | Должность</code> участника.{hint}")


@router.message(Setup.profile, F.text & ~F.text.startswith("/") & ~F.text.in_(kb.MENU_BUTTONS), HasRole(Role.HOST))
async def profile_answer(
    message: Message, state: FSMContext, service: GameService, sessions: Sessions, deliverer: Deliverer
) -> None:
    data = await state.get_data()
    try:
        profile = parse_member(message.text, data["user_id"], Role.PLAYER, data["default_name"])
        await service.add_member(profile)
    except TeamError as exc:
        if service.state is not None:
            await state.clear()
        await message.answer(f"⚠️ {texts.esc(exc)}")
        return
    await state.clear()
    member = await sessions.member(service.id, profile.user_id)
    if member and member.is_registered:
        await deliverer.deliver((service.outgoing((profile.user_id,), "Вас добавили в команду. Откройте /games."),))
    else:
        await message.answer("Попросите участника открыть бота и отправить /start.")
    await _show_team(message, service, sessions)


@router.message(Command("team_remove", "team_role"), HasRole(Role.HOST))
async def edit_member(
    message: Message, command: CommandObject, state: FSMContext, service: GameService, sessions: Sessions
) -> None:
    args = (command.args or "").split()
    try:
        if command.command.lower() == "team_remove" and len(args) == 1:
            role = None
        elif command.command.lower() == "team_role" and len(args) == 2:
            role = {"игрок": Role.PLAYER, "наблюдатель": Role.OBSERVER}.get(args[1].lower())
            if role is None:
                raise TeamError("Доступные роли участника: игрок, наблюдатель.")
        else:
            raise TeamError("Формат: /team_remove ID или /team_role ID игрок.")
        await service.edit_member(parse_user_id(args[0]), role)
    except TeamError as exc:
        await message.answer(f"⚠️ {texts.esc(exc)}")
        return
    await state.clear()
    await _show_team(message, service, sessions)
