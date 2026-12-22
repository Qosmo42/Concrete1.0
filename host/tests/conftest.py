from io import BytesIO

import pytest
from PIL import Image


@pytest.fixture
def jpeg():
    output = BytesIO()
    with Image.new("RGB", (488, 1080), "white") as image:
        image.save(output, format="JPEG")
    return output.getvalue()


@pytest.fixture
def node():
    return {
        "id": 1,
        "role": "button",
        "text": "发送",
        "desc": "",
        "hint": "",
        "resource_id": "btn_send",
        "bounds": [920, 2180, 1056, 2268],
        "clickable": True,
        "editable": False,
        "scrollable": False,
        "checkable": False,
        "checked": False,
        "focused": False,
        "selected": False,
        "enabled": True,
    }


@pytest.fixture
def observation(node):
    return {
        "snapshot_id": "snap-17",
        "timestamp_ms": 1766028000123,
        "package_name": "com.tencent.mm",
        "activity_name": ".ui.LauncherUI",
        "keyboard_visible": False,
        "has_active_root": True,
        "tree_hash": "a1b2c3d4",
        "screen": {"width": 1080, "height": 2388},
        "nodes": [node],
        "screenshot": None,
    }


@pytest.fixture
def notification():
    return {
        "key": "0|com.tencent.mm|1",
        "package_name": "com.tencent.mm",
        "post_time_ms": 1766028000000,
        "title": "张总",
        "text": "明天的方案发我一下",
        "big_text": "",
        "sub_text": "",
        "conversation_title": "",
        "messages": [
            {"sender": "张总", "text": "在吗", "time_ms": 1766027990000},
            {"sender": "张总", "text": "明天的方案发我一下", "time_ms": 1766028000000},
        ],
        "is_ongoing": False,
        "has_inline_reply": True,
    }
