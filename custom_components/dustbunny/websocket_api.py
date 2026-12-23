"""Commands for the app in the sidebar.

Home Assistant has already signed the user in. Who they are in the household, and
what they may do there, follows from their account.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from functools import wraps
import hashlib
import hmac
import re
import secrets
from time import monotonic
from typing import Any

from homeassistant.components import websocket_api
from homeassistant.components.person import DOMAIN as PERSON_DOMAIN
from homeassistant.components.websocket_api import ActiveConnection
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
import probatio

from .const import SIGNAL_CHANGED, SIGNAL_NOTICE
from .coordinator import DustbunnyCoordinator
from .errors import ChoreError, Reason
from .household import Actor, Notice
from .notifications import phones
from .services import get_coordinator

PIN = re.compile(r"\d{4,8}", re.ASCII)
PIN_TRIES = 5
PIN_WAIT = 5 * 60

type Message = dict[str, Any]
type Command = Callable[
    [HomeAssistant, ActiveConnection, Message, DustbunnyCoordinator],
    Awaitable[Any],
]


@callback
def async_setup_websocket_api(hass: HomeAssistant) -> None:
    """Register the commands."""
    websocket_api.async_register_command(hass, ws_state)
    websocket_api.async_register_command(hass, ws_act)
    websocket_api.async_register_command(hass, ws_claim)
    websocket_api.async_register_command(hass, ws_subscribe)


def _answer(
    command: Command,
) -> Callable[[HomeAssistant, ActiveConnection, Message], Awaitable[None]]:
    """Send what the command returns, or why it was refused."""

    @wraps(command)
    async def handle(
        hass: HomeAssistant, connection: ActiveConnection, msg: Message
    ) -> None:
        try:
            result = await command(hass, connection, msg, get_coordinator(hass))
        except ChoreError as err:
            connection.send_error(
                msg["id"],
                err.reason,
                str(err),
                translation_domain=err.translation_domain,
                translation_key=err.translation_key,
                translation_placeholders=err.translation_placeholders,
            )
        else:
            connection.send_result(msg["id"], result)

    return handle


def _actor(
    coordinator: DustbunnyCoordinator, connection: ActiveConnection, home: int | None
) -> Actor | None:
    return coordinator.household.actor_for_user(
        connection.user.id, home, connection.refresh_token_id
    )


def _accounts(hass: HomeAssistant, coordinator: DustbunnyCoordinator) -> list[Message]:
    """Return the people in Home Assistant who can sign in."""
    linked = {
        person.user_id: person.id
        for person in coordinator.household.data.people.values()
        if person.user_id
    }
    return [
        {
            "userId": user_id,
            "name": state.name,
            "personId": linked.get(user_id),
        }
        for state in hass.states.async_all(PERSON_DOMAIN)
        if (user_id := state.attributes.get("user_id"))
    ]


def _state(
    hass: HomeAssistant,
    coordinator: DustbunnyCoordinator,
    connection: ActiveConnection,
    home: int | None,
) -> Message:
    household = coordinator.household
    actor = _actor(coordinator, connection, home)
    if actor is None:
        # Someone who can sign in to Home Assistant, but isn't in a home here.
        admin = connection.user.is_admin
        return {
            "status": "stranger",
            "admin": admin,
            "name": connection.user.name or "",
            "people": [
                {"id": p.id, "name": p.name, "emoji": p.emoji}
                for p in household.unclaimed()
            ]
            if admin
            else [],
        }
    state = household.state(actor, coordinator.data[actor.home.id])
    assert actor.real
    state["status"] = "ready"
    state["me"]["phones"] = len(phones(hass, actor.real))
    state["accounts"] = _accounts(hass, coordinator) if actor.adult else []
    return state


@websocket_api.websocket_command(
    {
        probatio.Required("type"): "dustbunny/state",
        probatio.Optional("home"): probatio.Any(None, int),
    }
)
@websocket_api.async_response
@_answer
async def ws_state(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: Message,
    coordinator: DustbunnyCoordinator,
) -> Message:
    """Return everything the app shows."""
    return _state(hass, coordinator, connection, msg.get("home"))


@websocket_api.websocket_command(
    {
        probatio.Required("type"): "dustbunny/act",
        probatio.Required("action"): str,
        probatio.Optional("args", default=dict): dict,
        probatio.Optional("home"): probatio.Any(None, int),
    }
)
@websocket_api.async_response
@_answer
async def ws_act(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: Message,
    coordinator: DustbunnyCoordinator,
) -> Message:
    """Carry out an action, and return the new state."""
    action, args = msg["action"], msg["args"]
    actor = _actor(coordinator, connection, msg.get("home"))
    if actor is None:
        raise ChoreError("not_a_member", Reason.FORBIDDEN)
    result: Message = {}
    if action == "profile.pin":
        await _set_pin(hass, coordinator, actor, args.get("pin"))
    else:
        if action == "profile.switch":
            await _check_pin(hass, coordinator, actor, args)
        result = coordinator.async_act(actor, action, args)
    home = result.get("homeId", actor.home.id)
    return {
        "result": result,
        "state": _state(hass, coordinator, connection, home),
    }


@websocket_api.websocket_command(
    {
        probatio.Required("type"): "dustbunny/claim",
        probatio.Optional("person_id"): int,
        probatio.Optional("name"): str,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
@_answer
async def ws_claim(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: Message,
    coordinator: DustbunnyCoordinator,
) -> Message:
    """Let an administrator say who they are in the household."""
    coordinator.household.claim(
        connection.user.id, msg.get("name"), msg.get("person_id")
    )
    coordinator.async_changed()
    return _state(hass, coordinator, connection, None)


@websocket_api.websocket_command({probatio.Required("type"): "dustbunny/subscribe"})
@websocket_api.async_response
@_answer
async def ws_subscribe(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: Message,
    coordinator: DustbunnyCoordinator,
) -> None:
    """Tell the app about changes, and about messages for the person using it.

    This goes on when the integration is reloaded, so don't hold on to the coordinator.
    """

    @callback
    def changed() -> None:
        connection.send_event(msg["id"], {"kind": "changed"})

    @callback
    def notice(person_id: int, message: Notice) -> None:
        actor = _actor(get_coordinator(hass), connection, None)
        if actor and actor.person_id == person_id:
            connection.send_event(
                msg["id"],
                {
                    "kind": "notice",
                    "key": message.key,
                    "placeholders": message.placeholders,
                },
            )

    remove_changed = async_dispatcher_connect(hass, SIGNAL_CHANGED, changed)
    remove_notice = async_dispatcher_connect(hass, SIGNAL_NOTICE, notice)

    @callback
    def unsubscribe() -> None:
        remove_changed()
        remove_notice()

    connection.subscriptions[msg["id"]] = unsubscribe


def hash_pin(pin: str, salt: str | None = None) -> str:
    """Return a PIN as salt and hash. Slow on purpose, so not for the event loop."""
    salt = salt or secrets.token_hex(16)
    digest = hashlib.scrypt(
        pin.encode(), salt=salt.encode(), n=2**14, r=8, p=1, dklen=32
    )
    return f"{salt}:{digest.hex()}"


def pin_matches(pin: str, stored: str) -> bool:
    """Return if the PIN is right. Slow on purpose, so not for the event loop."""
    return hmac.compare_digest(hash_pin(pin, stored.split(":", maxsplit=1)[0]), stored)


async def _set_pin(
    hass: HomeAssistant, coordinator: DustbunnyCoordinator, actor: Actor, pin: Any
) -> None:
    pin_hash = None
    if pin:
        if not isinstance(pin, str) or not PIN.fullmatch(pin):
            raise ChoreError("pin_invalid")
        pin_hash = await hass.async_add_executor_job(hash_pin, pin)
    coordinator.household.set_pin(actor, pin_hash)
    coordinator.async_changed()


async def _check_pin(
    hass: HomeAssistant, coordinator: DustbunnyCoordinator, actor: Actor, args: Message
) -> None:
    """Guard the way back from a child's profile to the parent's."""
    real = actor.real
    if real is None or real.pin_hash is None or not actor.borrowed:
        return
    device = actor.device or ""
    tries, until = coordinator.pin_tries.get(device, (0, 0.0))
    if until < monotonic():
        tries, until = 0, monotonic() + PIN_WAIT
    if tries >= PIN_TRIES:
        raise ChoreError("pin_wait", Reason.FORBIDDEN)
    # Count first: several tries may be on their way at the same time.
    coordinator.pin_tries[device] = (tries + 1, until)
    pin = str(args.get("pin") or "")[:16]
    if not await hass.async_add_executor_job(pin_matches, pin, real.pin_hash):
        raise ChoreError("pin_wrong", Reason.FORBIDDEN)
    coordinator.pin_tries.pop(device, None)
