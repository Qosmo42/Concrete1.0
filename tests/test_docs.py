"""The automations in the guide do what they say."""

from pathlib import Path
import re

from homeassistant.setup import async_setup_component
from homeassistant.util.yaml import parse_yaml
from pytest_homeassistant_custom_component.common import async_mock_service

GUIDE = Path(__file__).parents[1] / "docs" / "home-assistant.md"


async def test_examples(hass, entry, coordinator):
    room = next(r for r in coordinator.household.data.rooms.values() if r.id == 4)
    room.name = "Living room"
    task = next(
        t for t in coordinator.household.data.tasks.values() if t.room_id == room.id
    )
    task.name = "Vacuum the floor"

    text = GUIDE.read_text(encoding="utf-8")
    event = next(iter(hass.states.async_entity_ids("event")))
    text = text.replace("event.home_chore", event)
    examples = [parse_yaml(b) for b in re.findall(r"```yaml\n(.*?)```", text, re.S)]
    assert len(examples) == 2
    spoken = async_mock_service(hass, "tts", "speak")
    hass.states.async_set("vacuum.robot", "cleaning")
    assert await async_setup_component(
        hass,
        "automation",
        {
            "automation": [
                {"alias": f"Example {i}", **e} for i, e in enumerate(examples)
            ]
        },
    )
    await hass.async_block_till_done()
    assert {s.state for s in hass.states.async_all("automation")} == {"on"}

    hass.states.async_set("vacuum.robot", "returning")
    await hass.async_block_till_done()
    done = list(coordinator.household.data.completions.values())
    assert [(c.task_name, c.person_id) for c in done] == [("Vacuum the floor", None)]
    assert [c.data["message"] for c in spoken] == [
        "The robot finished Vacuum the floor."
    ]
