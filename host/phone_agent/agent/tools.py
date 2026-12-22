"""One registry supplies both the model schema and argument validation at ingress."""

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter

from phone_agent.device.controller import PhoneController
from phone_agent.device.protocol import GlobalAction, ObserveResult
from phone_agent.memory.models import TrustLevel
from phone_agent.memory.store import MemoryStore

Name = Annotated[str, Field(min_length=1)]
NodeId = Annotated[int, Field(gt=0)]
Pixel = Annotated[int, Field(ge=0)]


class Args(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", hide_input_in_errors=True)


class ContactArgs(Args):
    platform: Name
    handle: Name


class UpdateContact(ContactArgs):
    display_name: str | None = None
    notes: str | None = None
    style_hint: str | None = None
    trust_level: TrustLevel | None = None


class Landmarks(Args):
    package_name: Name | None = None


class LandmarkArgs(Args):
    package_name: Name
    name: Name
    deep_link: str | None = None
    hint: str | None = None


class TapNode(Args):
    node_id: NodeId


class Tap(Args):
    x: Pixel
    y: Pixel


class LongPress(Tap):
    duration_ms: int = Field(default=650, ge=1, le=60_000)


class Swipe(Args):
    start_x: Pixel
    start_y: Pixel
    end_x: Pixel
    end_y: Pixel
    duration_ms: int = Field(default=360, ge=11, le=60_000)


class InputText(Args):
    text: str
    node_id: NodeId | None = None
    clear: bool = False
    submit: bool = False


class Global(Args):
    action: GlobalAction


class Launch(Args):
    package_name: Name
    deep_link: Name | None = None


class Reply(Args):
    key: Name
    text: Name


class Ask(Args):
    reason: Name
    kind: Literal["draft_reply", "external_action"] = "external_action"
    proposed_text: str | None = None
    conversation_key: Name | None = None


class Finish(Args):
    summary: Name


READ_TOOLS = {
    "memory_get_contact": ContactArgs,
    "memory_upsert_contact": UpdateContact,
    "memory_list_landmarks": Landmarks,
    "memory_save_landmark": LandmarkArgs,
    "notif_list": Args,
    "app_list": Args,
}
DEVICE_TOOLS = {
    "tap_node": TapNode,
    "tap": Tap,
    "long_press": LongPress,
    "swipe": Swipe,
    "input_text": InputText,
    "global_action": Global,
    "launch_app": Launch,
    "reply_notification": Reply,
}
SERIAL_TOOLS = {**DEVICE_TOOLS, "request_human_approval": Ask, "finish": Finish}
_REGISTRY = {**READ_TOOLS, **SERIAL_TOOLS}
TOOLS = [
    {
        "type": "function",
        "function": {"name": name, "parameters": model.model_json_schema()},
    }
    for name, model in _REGISTRY.items()
]
DEFERRED = {
    "status": "deferred",
    "reason": (
        "Only one GUI-mutating action executes per screen observation; "
        "re-evaluate on the updated screen."
    ),
}
_JSON = TypeAdapter(Any)


def validate_args(tool_name: str, args: dict) -> dict:
    if tool_name not in _REGISTRY:
        raise ValueError(f"Unknown tool: {tool_name}")
    return _REGISTRY[tool_name].model_validate(args).model_dump(exclude_none=True)


async def execute_read(
    phone: PhoneController, store: MemoryStore, name: str, args: dict
) -> Any:
    match name:
        case "memory_get_contact":
            row = store.get_contact(**args)
        case "memory_upsert_contact":
            row = store.upsert_contact(**args)
        case "memory_list_landmarks":
            row = store.list_landmarks(**args)
        case "memory_save_landmark":
            row = store.save_landmark(**args)
        case "notif_list":
            row = await phone.list_notifications()
        case "app_list":
            row = await phone.list_apps()
        case _:
            raise ValueError(f"Unknown read tool: {name}")
    return _JSON.dump_python(row, mode="json")


async def execute_device(
    phone: PhoneController, tool_name: str, args: dict, obs: ObserveResult
) -> dict:
    extra = {}
    match tool_name:
        case "tap_node":
            settle = await phone.tap_node(snapshot_id=obs.snapshot_id, **args)
        case "tap":
            settle = await phone.tap(**args)
        case "long_press":
            settle = await phone.long_press(**args)
        case "swipe":
            settle = await phone.swipe(**args)
        case "input_text":
            snapshot_id = obs.snapshot_id if "node_id" in args else None
            result, settle = await phone.input_text(snapshot_id=snapshot_id, **args)
            extra["method"] = result.method
        case "global_action":
            settle = await phone.global_action(**args)
        case "launch_app":
            settle = await phone.launch_app(**args)
        case "reply_notification":
            await phone.reply(**args)
            settle = await phone.wait_idle()
        case _:
            raise ValueError(f"Unknown device action: {tool_name}")
    return {"status": "executed", "settle": settle.model_dump(), **extra}
