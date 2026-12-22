import secrets
import shlex
from io import BytesIO
from pathlib import Path

import pytest
from PIL import Image

from phone_agent.device.adb import AdbShell


class DeviceTrace(AdbShell):
    def __init__(self, *outputs):
        super().__init__()
        self.outputs = iter(outputs)
        self.commands = []

    async def _run(self, *args):
        self.commands.append(args)
        return next(self.outputs)


async def test_exact_token_and_forward():
    token = secrets.token_urlsafe()
    adb = DeviceTrace(b"", f"Row: 0 token={token}\r\n".encode(), b"No result found.")
    await adb.setup_forward()
    assert await adb.fetch_portal_token() == token
    assert adb.commands == [
        ("forward", "tcp:18765", "tcp:18765"),
        ("shell", "content query --uri content://dev.phoneagent.portal/token"),
    ]
    with pytest.raises(ValueError, match="one Portal token row"):
        await adb.fetch_portal_token()


@pytest.mark.parametrize(
    ("state", "is_on"),
    [("ON", True), ("OFF", False), ("TURNING_ON", False), ("TURNING_OFF", False)],
)
async def test_wake_once_and_check_policy(state, is_on):
    policy = (
        "KeyguardServiceDelegate\n"
        "  deviceHasKeyguard=true\n"
        f"  screenState=SCREEN_STATE_{state}\n"
        "  interactiveState=INTERACTIVE_STATE_SLEEP\n"
    )
    adb = DeviceTrace(b"mWakefulness=Asleep", b"", policy.encode())
    assert await adb.wake_and_check_screen() is is_on
    assert adb.commands == [
        ("shell", "dumpsys power"),
        ("shell", "input keyevent KEYCODE_WAKEUP"),
        ("shell", "dumpsys window policy"),
    ]


async def test_missing_screen_state_is_an_error_even_if_awake():
    adb = DeviceTrace(
        b"mWakefulness=Awake", b"KeyguardServiceDelegate\n  deviceHasKeyguard=true"
    )
    with pytest.raises(ValueError, match="Missing screenState"):
        await adb.wake_and_check_screen()
    assert adb.commands == [
        ("shell", "dumpsys power"),
        ("shell", "dumpsys window policy"),
    ]


async def test_uri_and_file_names_remain_one_shell_argument():
    adb = DeviceTrace(b"Starting: Intent", b"", b"", b"Result: Bundle[{}]")
    uri = "https://example.org/?topic=中文&count=1"
    await adb.open_deep_link(uri, "dev.phoneagent.portal")
    args = shlex.split(adb.commands[0][1])
    assert args == [
        "am",
        "start",
        "-a",
        "android.intent.action.VIEW",
        "-d",
        uri,
        "-p",
        "dev.phoneagent.portal",
    ]
    remote = await adb.push_media(Path("相片 A & B's.jpg"))
    assert remote == "/sdcard/Pictures/PhoneAgent/相片 A & B's.jpg"
    assert adb.commands[2] == ("push", "相片 A & B's.jpg", remote)
    assert shlex.split(adb.commands[3][1]) == [
        "content",
        "call",
        "--uri",
        "content://media",
        "--method",
        "scan_file",
        "--arg",
        remote,
    ]


async def test_screencap_binary_png_is_scaled_proportionally():
    raw = BytesIO()
    with Image.new("RGBA", (1080, 2388)) as image:
        image.save(raw, format="PNG")
    adb = DeviceTrace(raw.getvalue())
    result = await adb.screencap_jpeg()
    assert adb.commands == [("exec-out", "screencap", "-p")]
    with Image.open(BytesIO(result)) as image:
        assert image.size == (488, 1080)
        assert image.format == "JPEG"
