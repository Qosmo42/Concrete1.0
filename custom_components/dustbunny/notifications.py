"""Notifications through the Home Assistant companion app."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from homeassistant.components.notify import DOMAIN as NOTIFY_DOMAIN
from homeassistant.const import CONF_WEBHOOK_ID, EVENT_CORE_CONFIG_UPDATE
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers.translation import (
    async_get_cached_translations,
    async_load_integrations,
)

from .const import DOMAIN, LOGGER, NOTIFY_APPROVE, NOTIFY_DONE, PANEL_URL
from .errors import ChoreError

if TYPE_CHECKING:
    from .coordinator import DustbunnyConfigEntry
    from .household import Notice
    from .models import Person

MOBILE_APP_DOMAIN = "mobile_app"
EVENT_NOTIFICATION_ACTION = "mobile_app_notification_action"


@callback
def phones(hass: HomeAssistant, person: Person) -> list[str]:
    """Return the notify actions of someone's phones and tablets."""
    entries = hass.config_entries.async_loaded_entries(MOBILE_APP_DOMAIN)
    if not person.user_id or not entries:
        return []
    # Not everyone uses the companion app, and it needs a lot. With an entry loaded
    # it is in memory already.
    from homeassistant.components.mobile_app.util import (  # noqa: PLC0415
        get_notify_service,
        supports_push,
    )

    services = []
    for entry in entries:
        if entry.data.get("user_id") != person.user_id:
            continue
        webhook_id = entry.data[CONF_WEBHOOK_ID]
        if supports_push(hass, webhook_id) and (
            service := get_notify_service(hass, webhook_id)
        ):
            services.append(service)
    return services


@callback
def words(hass: HomeAssistant, key: str, **placeholders: str) -> str:
    """Return a text in the language of Home Assistant, or else in English."""
    name = f"component.{DOMAIN}.common.{key}"
    for language in (hass.config.language, "en"):
        texts = async_get_cached_translations(hass, language, "common", DOMAIN)
        if name in texts:
            return texts[name].format(**placeholders)
    return key


@callback
def async_send(
    hass: HomeAssistant, entry: DustbunnyConfigEntry, person: Person, notice: Notice
) -> None:
    """Send a message to all of someone's phones, with a button where that helps."""
    url = f"/{PANEL_URL}/{notice.path}"
    data: dict[str, Any] = {
        "tag": f"dustbunny-{notice.tag}",
        "group": "dustbunny",
        "channel": "Dustbunny",
        # Where a tap leads, on iOS and Android.
        "url": url,
        "clickAction": url,
    }
    if notice.done_task is not None:
        action = f"{NOTIFY_DONE}_{notice.home_id}_{notice.done_task}"
        data["actions"] = [{"action": action, "title": words(hass, "button_done")}]
    elif notice.approve is not None:
        action = f"{NOTIFY_APPROVE}_{notice.home_id}_{notice.approve}"
        data["actions"] = [{"action": action, "title": words(hass, "button_approve")}]
    message = {
        "title": words(hass, f"notice_{notice.key}_title", **notice.placeholders),
        "message": words(hass, f"notice_{notice.key}_body", **notice.placeholders),
        "data": data,
    }
    for service in phones(hass, person):
        entry.async_create_task(
            hass,
            hass.services.async_call(NOTIFY_DOMAIN, service, message),
            f"dustbunny notify {service}",
        )


@callback
def async_listen(hass: HomeAssistant, entry: DustbunnyConfigEntry) -> None:
    """Handle taps on buttons in notifications, and a change of language."""

    @callback
    def handle(event: Event) -> None:
        parts = str(event.data.get("action", "")).rsplit("_", 2)
        if len(parts) != 3 or parts[0] not in (NOTIFY_DONE, NOTIFY_APPROVE):
            return
        kind, home, target = parts
        # The app's own account is behind the event, so nobody can act as another.
        if not (home.isdecimal() and target.isdecimal() and event.context.user_id):
            return
        coordinator = entry.runtime_data
        actor = coordinator.household.actor_for_user(event.context.user_id, int(home))
        if actor is None or actor.home.id != int(home):
            return
        action = "task.done" if kind == NOTIFY_DONE else "completion.approve"
        try:
            coordinator.async_act(actor, action, {"id": int(target)})
        except ChoreError as err:
            # An old notification: somebody did it already, or the task is gone.
            LOGGER.debug("Notification button had no effect: %s", err)

    async def load_words(event: Event) -> None:
        if "language" in event.data:
            await async_load_integrations(hass, {DOMAIN})

    entry.async_on_unload(hass.bus.async_listen(EVENT_NOTIFICATION_ACTION, handle))
    entry.async_on_unload(hass.bus.async_listen(EVENT_CORE_CONFIG_UPDATE, load_words))
