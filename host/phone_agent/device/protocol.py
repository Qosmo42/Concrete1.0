"""JSON-RPC 2.0 messages exchanged with the local Android Portal."""

from enum import IntEnum
from typing import Literal, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    TypeAdapter,
    field_validator,
    model_serializer,
    model_validator,
)

Method = Literal[
    "system.ping",
    "ui.observe",
    "ui.wait_idle",
    "action.tap_node",
    "action.tap",
    "action.long_press",
    "action.swipe",
    "action.input_text",
    "action.global",
    "app.launch",
    "app.list",
    "notif.list",
    "notif.reply",
]
GlobalAction = Literal["back", "home", "recents", "notifications"]


class WireModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, hide_input_in_errors=True)

    @model_serializer(mode="wrap")
    def serialize_wire(self, serialize):
        # Keep explicit nulls (screenshot, invalid request ID), omit absent fields.
        return {
            key: value
            for key, value in serialize(self).items()
            if value is not None or key in self.model_fields_set
        }


class ActionResult(WireModel):
    ok: Literal[True]

    @field_validator("ok", mode="before")
    @classmethod
    def require_true(cls, value: object):
        if value is not True:
            raise ValueError("ok must be JSON true")
        return value


class Screen(WireModel):
    width: int = Field(gt=0)
    height: int = Field(gt=0)


class DisplayInfo(Screen):
    rotation: int


class PingResult(ActionResult):
    version: str
    a11y_connected: bool
    notif_connected: bool
    sdk_int: int
    screen: DisplayInfo


class UiNode(WireModel):
    id: int = Field(gt=0)
    role: Literal[
        "button",
        "input",
        "text",
        "image",
        "checkbox",
        "switch",
        "list",
        "tab",
        "webview",
        "item",
    ]
    text: str
    desc: str
    hint: str
    resource_id: str
    bounds: list[int] = Field(min_length=4, max_length=4)
    clickable: bool
    editable: bool
    scrollable: bool
    checkable: bool
    checked: bool
    focused: bool
    selected: bool
    enabled: bool


class ScreenshotData(Screen):
    mime: Literal["image/jpeg"]
    base64: str


class ObserveResult(WireModel):
    snapshot_id: str
    timestamp_ms: int
    package_name: str
    activity_name: str
    keyboard_visible: bool
    has_active_root: bool
    tree_hash: str
    screen: Screen
    nodes: list[UiNode]
    screenshot: ScreenshotData | None
    screenshot_error: (
        Literal["SCREENSHOT_COOLDOWN", "SCREENSHOT_SECURE_WINDOW"] | None
    ) = None

    @model_validator(mode="after")
    def check_screenshot(self) -> Self:
        if "screenshot_error" in self.model_fields_set and (
            self.screenshot is not None or self.screenshot_error is None
        ):
            raise ValueError(
                "screenshot_error requires a null screenshot and error name"
            )
        return self


class SettleResult(WireModel):
    settled: bool
    elapsed_ms: int
    event_count: int


class InputResult(ActionResult):
    method: Literal["set_text", "clipboard_paste"]


class AppInfo(WireModel):
    package_name: str
    label: str


class Message(WireModel):
    sender: str
    text: str
    time_ms: int


class NotificationEvent(WireModel):
    key: str
    package_name: str
    post_time_ms: int
    title: str
    text: str
    big_text: str
    sub_text: str
    conversation_title: str
    messages: list[Message]
    is_ongoing: bool
    has_inline_reply: bool


class NotificationRemoved(WireModel):
    key: str
    package_name: str
    timestamp_ms: int


class Notifications(WireModel):
    active: list[NotificationEvent]
    recent: list[NotificationEvent] = Field(max_length=50)


class ErrorCode(IntEnum):
    INVALID_REQUEST = -32600
    METHOD_NOT_FOUND = -32601
    INVALID_PARAMS = -32602
    INTERNAL_ERROR = -32603
    A11Y_UNAVAILABLE = -32001
    NOTIF_UNAVAILABLE = -32002
    NODE_NOT_FOUND = -32003
    ACTION_FAILED = -32004
    SCREENSHOT_COOLDOWN = -32010
    SCREENSHOT_SECURE_WINDOW = -32011
    NOTIFICATION_NOT_FOUND = -32012
    NO_INLINE_REPLY = -32013


class RpcError(WireModel):
    code: int
    message: str
    data: dict[Literal["retry_after_ms"], int] | None = None

    @model_validator(mode="after")
    def check_error(self) -> Self:
        code = ErrorCode(self.code)
        if self.message != code.name:
            raise ValueError(f"expected {code.name} for {self.code}")
        if "data" in self.model_fields_set and (
            code != ErrorCode.SCREENSHOT_COOLDOWN or not self.data
        ):
            raise ValueError("only SCREENSHOT_COOLDOWN accepts retry_after_ms")
        return self


class PortalRpcError(RuntimeError):
    def __init__(self, error: RpcError):
        self.code, self.message, self.data = error.code, error.message, error.data
        super().__init__(f"{self.code} {self.message}")


class Request(WireModel):
    jsonrpc: Literal["2.0"] = "2.0"
    id: str
    method: Method
    params: dict[str, object]


class Success(WireModel):
    jsonrpc: Literal["2.0"]
    id: str
    result: dict[str, object] | list[dict[str, object]]


class Failure(WireModel):
    jsonrpc: Literal["2.0"]
    id: str | None
    error: RpcError


class Posted(WireModel):
    jsonrpc: Literal["2.0"]
    method: Literal["event.notification_posted"]
    params: NotificationEvent


class Removed(WireModel):
    jsonrpc: Literal["2.0"]
    method: Literal["event.notification_removed"]
    params: NotificationRemoved


Event = Posted | Removed
INCOMING = TypeAdapter(Success | Failure | Event, config=WireModel.model_config)
