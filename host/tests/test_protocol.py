import json
from base64 import b64encode

import pytest
from pydantic import ValidationError

from phone_agent.device.protocol import (
    INCOMING,
    ActionResult,
    ErrorCode,
    Failure,
    ObserveResult,
    PingResult,
    Posted,
    Request,
    RpcError,
    UiNode,
)


def test_request_and_ping():
    request = {"jsonrpc": "2.0", "id": "req-001", "method": "system.ping", "params": {}}
    assert Request.model_validate(request).model_dump() == request
    result = {
        "ok": True,
        "version": "0.1.0",
        "a11y_connected": True,
        "notif_connected": False,
        "sdk_int": 34,
        "screen": {"width": 1080, "height": 2388, "rotation": 0},
    }
    frame = {"jsonrpc": "2.0", "id": "req-001", "result": result}
    response = INCOMING.validate_json(json.dumps(frame))
    assert PingResult.model_validate(response.result).model_dump() == result
    assert json.loads(response.model_dump_json()) == frame


def test_observe_image_roundtrip(observation, jpeg):
    observation["screenshot"] = {
        "width": 488,
        "height": 1080,
        "mime": "image/jpeg",
        "base64": b64encode(jpeg).decode("ascii"),
    }
    parsed = ObserveResult.model_validate_json(json.dumps(observation))
    assert json.loads(parsed.model_dump_json()) == observation
    assert parsed.nodes[0].text == "发送"
    with pytest.raises(ValidationError):
        ObserveResult.model_validate(
            observation | {"screenshot_error": "SCREENSHOT_COOLDOWN"}
        )


@pytest.mark.parametrize(
    "error", [None, "SCREENSHOT_COOLDOWN", "SCREENSHOT_SECURE_WINDOW"]
)
def test_tree_without_screenshot(observation, error):
    if error:
        observation["screenshot_error"] = error
    parsed = ObserveResult.model_validate_json(json.dumps(observation))
    assert parsed.screenshot is None
    assert parsed.screenshot_error == error
    assert json.loads(parsed.model_dump_json()) == observation


def test_messaging_style(notification):
    event = {
        "jsonrpc": "2.0",
        "method": "event.notification_posted",
        "params": notification,
    }
    parsed = INCOMING.validate_json(json.dumps(event))
    assert isinstance(parsed, Posted)
    assert [msg.text for msg in parsed.params.messages] == [
        "在吗",
        "明天的方案发我一下",
    ]
    assert json.loads(parsed.model_dump_json()) == event
    with pytest.raises(ValidationError):
        INCOMING.validate_python(event | {"id": None})


@pytest.mark.parametrize("code", list(ErrorCode))
def test_standard_error_roundtrip(code):
    error = {"code": code.value, "message": code.name}
    if code == ErrorCode.SCREENSHOT_COOLDOWN:
        error["data"] = {"retry_after_ms": 650}
    frame = {"jsonrpc": "2.0", "id": None, "error": error}
    parsed = INCOMING.validate_json(json.dumps(frame))
    assert isinstance(parsed, Failure)
    assert json.loads(parsed.model_dump_json()) == frame


def test_internal_error_keeps_request_id_and_rejects_device_details():
    error = {"code": -32603, "message": "INTERNAL_ERROR"}
    frame = {"jsonrpc": "2.0", "id": "req-42", "error": error}
    parsed = INCOMING.validate_json(json.dumps(frame))
    assert isinstance(parsed, Failure)
    assert parsed.error.code == ErrorCode.INTERNAL_ERROR
    assert json.loads(parsed.model_dump_json()) == frame
    with pytest.raises(ValidationError):
        RpcError.model_validate(error | {"message": "ACTION_FAILED"})
    with pytest.raises(ValidationError):
        RpcError.model_validate(error | {"data": {"retry_after_ms": 1}})


def test_reject_noncanonical_fields_and_values(node, observation):
    for invalid in [
        {"role": "view"},
        {"clickable": 1},
        {"bounds": [1, 2]},
        {"node_id": 1},
    ]:
        with pytest.raises(ValidationError):
            UiNode.model_validate(node | invalid)
    with pytest.raises(ValidationError):
        ObserveResult.model_validate(observation | {"image_base64": "test"})
    with pytest.raises(ValidationError):
        RpcError(code=-32010, message="SCREENSHOT_SECURE_WINDOW")
    with pytest.raises(ValidationError):
        RpcError(code=-32010, message="SCREENSHOT_COOLDOWN", data={"retryAfterMs": 1})


@pytest.mark.parametrize("value", [1, 1.0, "true", False])
def test_success_requires_literal_json_true(value):
    with pytest.raises(ValidationError):
        ActionResult.model_validate({"ok": value})


def test_invalid_envelopes_do_not_print_payload():
    with pytest.raises(ValidationError) as info:
        INCOMING.validate_json('{"base64":"sensitive_image_data"}')
    assert "sensitive_image_data" not in str(info.value)
