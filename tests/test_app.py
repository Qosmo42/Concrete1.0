"""The app's side: its commands, who may use them, and notifications."""

from datetime import timedelta
from unittest.mock import patch

from homeassistant.auth.const import GROUP_ID_ADMIN, GROUP_ID_USER
from homeassistant.core import Context
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
import pytest
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_fire_time_changed,
    async_mock_service,
)

from custom_components.dustbunny import websocket_api
from custom_components.dustbunny.websocket_api import hash_pin, pin_matches

from .conftest import task_id


class App:
    """The app on one device."""

    def __init__(self, socket):
        self.socket = socket

    async def send(self, kind, **data):
        await self.socket.send_json_auto_id({"type": f"dustbunny/{kind}", **data})
        return await self.socket.receive_json()

    async def state(self, **data):
        answer = await self.send("state", **data)
        assert answer["success"], answer
        return answer["result"]

    async def ok(self, action, **args):
        answer = await self.send("act", action=action, args=args)
        assert answer["success"], answer
        return answer["result"]["state"]

    async def refused(self, action, **args):
        answer = await self.send("act", action=action, args=args)
        assert not answer["success"]
        assert answer["error"]["message"]
        return answer["error"]


@pytest.fixture
async def open_app(hass, entry, hass_ws_client):
    """Return a function that opens the app as a user."""

    async def opening(user_id, admin=False):
        user = await hass.auth.async_get_user(user_id)
        if user is None:
            user = await hass.auth.async_create_user(
                user_id, group_ids=[GROUP_ID_ADMIN if admin else GROUP_ID_USER]
            )
        token = await hass.auth.async_create_refresh_token(user, "https://app.test/")
        access = hass.auth.async_create_access_token(token)
        return App(await hass_ws_client(hass, access)), user

    return opening


async def test_state_and_actions(hass, open_app, coordinator):
    anna, _ = await open_app("u-anna")
    state = await anna.state(home=None)
    assert state["status"] == "ready"
    assert state["me"]["id"] == 2
    assert state["me"]["phones"] == 0
    assert state["accounts"] == [
        {"userId": "u-anna", "name": "Anna", "personId": 2},
        {"userId": "u-sam", "name": "Sam", "personId": 3},
    ]
    hoover = task_id(coordinator, "Hoover")
    state = await anna.ok("task.done", id=hoover)
    assert state["board"]["week"][str(state["me"]["id"])] == 2
    error = await anna.refused("task.done", id=hoover)
    assert error["code"] == "conflict"
    assert error["message"] == "This was already done that day"

    state = await anna.ok("home.create", name="Cottage")
    assert state["home"]["name"] == "Cottage", "the app moves to the new home"
    assert (await anna.state(home=1))["home"]["name"] == "Our place"


async def test_a_child_is_kept_to_their_own(open_app, coordinator):
    sam, _ = await open_app("u-sam")
    state = await sam.state()
    assert state["accounts"] == []
    assert all(m["userId"] is None for m in state["members"])
    assert (await sam.refused("vacation.start"))["code"] == "forbidden"
    answer = await sam.send("claim", name="Boss")
    assert answer["error"]["code"] == "unauthorized"


async def test_strangers(hass, open_app, coordinator):
    visitor, _ = await open_app("visitor")
    state = await visitor.state()
    assert state == {
        "status": "stranger",
        "admin": False,
        "name": "visitor",
        "people": [],
    }
    assert (await visitor.refused("task.done", id=6))["code"] == "forbidden"
    assert (await visitor.send("claim", name="Me"))["error"]["code"] == "unauthorized"

    anna, _ = await open_app("u-anna")
    await anna.ok("member.add", name="Bob", role="adult")
    boss, user = await open_app("boss", admin=True)
    state = await boss.state()
    assert [p["name"] for p in state["people"]] == ["Bob"], "only people to claim"
    answer = await boss.send("claim", person_id=state["people"][0]["id"])
    assert answer["result"]["status"] == "ready"
    assert coordinator.household.person_of_user(user.id).name == "Bob"


async def test_a_child_on_a_parents_phone(hass, open_app, coordinator, monkeypatch):
    anna, _ = await open_app("u-anna")
    other, _ = await open_app("u-anna")
    coordinator.household.data.people[3].user_id = None
    assert (await anna.refused("profile.pin", pin="12"))["code"] == "invalid"
    assert (await anna.refused("profile.pin", pin=12345))["code"] == "invalid"
    state = await anna.ok("profile.pin", pin="2468")
    assert state["me"]["hasPin"] is True
    assert "2468" not in str(coordinator.household.data.dump())

    state = await anna.ok("profile.switch", personId=3)
    assert (state["me"]["id"], state["me"]["realId"]) == (3, 2)
    assert (await other.state())["me"]["id"] == 2, (
        "only on the phone that was handed over"
    )
    assert (await anna.refused("profile.pin", pin=None))["code"] == "forbidden"
    assert (await anna.refused("vacation.start"))["code"] == "forbidden"

    clock = 1000.0
    monkeypatch.setattr(websocket_api, "monotonic", lambda: clock)
    for _ in range(5):
        error = await anna.refused("profile.switch", personId=2, pin="0000")
        assert error["translation_key"] == "pin_wrong"
    error = await anna.refused("profile.switch", personId=2, pin="2468")
    assert error["translation_key"] == "pin_wait"
    clock += 301
    state = await anna.ok("profile.switch", personId=2, pin="2468")
    assert state["me"]["id"] == 2


def test_pin_stored_earlier_keeps_working():
    """Made with Node: crypto.scryptSync('2468', 'abc', 32)."""
    stored = "abc:f67ad49f541cded543342a94fdb58f9b050f810abb829f0774e4b2181e49fbfc"
    assert hash_pin("2468", "abc") == stored
    assert pin_matches("2468", stored)
    assert not pin_matches("2469", stored)


async def test_live_updates(hass, entry, open_app, coordinator):
    anna, _ = await open_app("u-anna")
    sam, _ = await open_app("u-sam")
    assert (await anna.send("subscribe"))["success"]
    await sam.ok("task.done", id=task_id(coordinator, "Dust", "Attic"))
    messages = [(await anna.socket.receive_json())["event"] for _ in range(2)]
    notice = next(m for m in messages if m["kind"] == "notice")
    assert notice["key"] == "approve"
    assert notice["placeholders"]["person"] == "Sam"
    assert {"kind": "changed"} in messages

    # Still listening after the integration was reloaded.
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert (await anna.socket.receive_json())["event"] == {"kind": "changed"}
    sam_now = entry.runtime_data.household.actor_for_user("u-sam")
    entry.runtime_data.async_act(sam_now, "member.update", {"name": "Sammy"})
    assert (await anna.socket.receive_json())["event"] == {"kind": "changed"}


async def test_without_a_household(hass, entry, open_app):
    anna, _ = await open_app("u-anna")
    await hass.config_entries.async_unload(entry.entry_id)
    answer = await anna.send("state")
    assert answer["error"]["code"] == "not_found"


@pytest.fixture
async def phone(hass, entry):
    """Give Anna a phone with the companion app."""
    sent = async_mock_service(hass, "notify", "mobile_app_anna")
    app = MockConfigEntry(
        domain="mobile_app",
        data={"user_id": "u-anna", "webhook_id": "hook", "device_name": "Anna"},
    )
    app.add_to_hass(hass)
    real = hass.config_entries.async_loaded_entries
    util = "homeassistant.components.mobile_app.util"
    with (
        patch.object(
            hass.config_entries,
            "async_loaded_entries",
            lambda domain: [app] if domain == "mobile_app" else real(domain),
        ),
        patch(f"{util}.supports_push", return_value=True),
        patch(f"{util}.get_notify_service", return_value="mobile_app_anna"),
    ):
        yield sent


async def test_approving_from_a_notification(hass, phone, coordinator, open_app):
    anna, _ = await open_app("u-anna")
    assert (await anna.state())["me"]["phones"] == 1
    sam = coordinator.household.actor_for_user("u-sam")
    dust = task_id(coordinator, "Dust", "Attic")
    coordinator.async_act(sam, "task.done", {"id": dust})
    await hass.async_block_till_done()
    assert len(phone) == 1
    data = phone[0].data["data"]
    assert data["clickAction"] == data["url"] == "/dustbunny/household"
    action = data["actions"][0]["action"]
    assert action.startswith("DUSTBUNNY_APPROVE_1_")

    async def tap(user_id, name=action):
        hass.bus.async_fire(
            "mobile_app_notification_action",
            {"action": name},
            context=Context(user_id=user_id),
        )
        await hass.async_block_till_done()
        return next(iter(coordinator.household.data.completions.values())).pending

    assert await tap("u-sam") is True, "a child can't approve their own work"
    assert await tap(None) is True
    assert await tap("u-anna", "DUSTBUNNY_APPROVE_1_x") is True
    assert await tap("u-anna", "SOMETHING_ELSE") is True
    assert await tap("u-anna", action.replace("_1_", "_7_")) is True
    assert await tap("u-anna") is False


async def test_daily_reminder(hass, phone, coordinator, freezer):
    anna = coordinator.household.actor_for_user("u-anna")
    coordinator.async_act(anna, "member.update", {"remindAt": "09:05"})
    freezer.tick(timedelta(minutes=5))
    async_fire_time_changed(hass, dt_util.utcnow())
    await hass.async_block_till_done()
    assert len(phone) == 1
    assert phone[0].data["data"]["url"] == "/dustbunny/today"

    coordinator.async_act(anna, "notify.test")
    await hass.async_block_till_done()
    assert len(phone) == 2


async def test_works_without_the_companion_app(hass, coordinator):
    assert await async_setup_component(hass, "homeassistant", {})
    anna = coordinator.household.actor_for_user("u-anna")
    coordinator.async_act(anna, "notify.test")
    await hass.async_block_till_done()


async def test_phone_messages_follow_the_language_of_home_assistant(
    hass, phone, coordinator, open_app
):
    await open_app("u-anna")
    await hass.config.async_update(language="nl")
    await hass.async_block_till_done()
    sam = coordinator.household.actor_for_user("u-sam")
    dust = task_id(coordinator, "Dust", "Attic")
    coordinator.async_act(sam, "task.done", {"id": dust})
    await hass.async_block_till_done()
    sent = phone[0].data
    assert sent["title"] == "Sam heeft een klusje gedaan"
    assert sent["message"] == "Dust (Attic) wacht op je goedkeuring."
    assert sent["data"]["actions"][0]["title"] == "Goedkeuren"
