"""ADB-only OS operations. Shell arguments are quoted for Android's shell."""

import asyncio
import re
import shlex
from io import BytesIO
from pathlib import Path, PurePosixPath

from PIL import Image


class AdbShell:
    def __init__(self, serial: str | None = None):
        self._command = ["adb"]
        if serial is not None:
            self._command.extend(["-s", serial])

    async def _run(self, *args: str) -> bytes:
        proc = await asyncio.create_subprocess_exec(
            *self._command,
            *args,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await proc.communicate()
        if proc.returncode:
            detail = (stderr or stdout).decode(errors="replace").strip()
            raise RuntimeError(f"adb {args[0]} failed ({proc.returncode}): {detail}")
        return stdout

    async def _shell(self, *args: str) -> str:
        stdout = await self._run("shell", shlex.join(args))
        return stdout.decode().strip()

    async def get_serial(self) -> str:
        serial = (await self._run("get-serialno")).decode().strip()
        if not serial or serial == "unknown" or any(c.isspace() for c in serial):
            raise ValueError("adb get-serialno did not identify one device")
        return serial

    async def fetch_portal_token(self) -> str:
        output = await self._shell(
            "content", "query", "--uri", "content://dev.phoneagent.portal/token"
        )
        row = re.fullmatch(r"Row: 0 token=(\S+)", output)
        if not row:
            raise ValueError("Expected one Portal token row from adb content query")
        return row[1]

    async def setup_forward(self, local_port: int = 18765, remote_port: int = 18765):
        await self._run("forward", f"tcp:{local_port}", f"tcp:{remote_port}")

    async def wake_and_check_screen(self) -> bool:
        """Wake if necessary, then report whether the display is fully on."""
        power = await self._shell("dumpsys", "power")
        state = re.search(r"\bmWakefulness=(Awake|Asleep|Dreaming|Dozing)\b", power)
        if not state:
            raise ValueError("Missing mWakefulness in dumpsys power")
        if state[1] != "Awake":
            await self._shell("input", "keyevent", "KEYCODE_WAKEUP")
        policy = await self._shell("dumpsys", "window", "policy")
        screen = re.search(
            r"\bscreenState=SCREEN_STATE_(ON|OFF|TURNING_ON|TURNING_OFF)\b", policy
        )
        if not screen:
            raise ValueError("Missing screenState in dumpsys window policy")
        return screen[1] == "ON"

    async def open_deep_link(self, uri: str, package_name: str | None = None) -> None:
        args = ["am", "start", "-a", "android.intent.action.VIEW", "-d", uri]
        if package_name is not None:
            args.extend(["-p", package_name])
        result = await self._shell(*args)
        if re.search("^Error:", result, re.MULTILINE):
            raise RuntimeError(result)

    async def push_media(
        self, local_path: Path, remote_dir: str = "/sdcard/Pictures/PhoneAgent"
    ) -> str:
        remote = str(PurePosixPath(remote_dir) / local_path.name)
        await self._shell("mkdir", "-p", remote_dir)
        await self._run("push", str(local_path), remote)
        await self._shell(
            "content",
            "call",
            "--uri",
            "content://media",
            "--method",
            "scan_file",
            "--arg",
            remote,
        )
        return remote

    async def screencap_jpeg(
        self, max_image_dim: int = 1080, jpeg_quality: int = 82
    ) -> bytes:
        png = await self._run("exec-out", "screencap", "-p")
        with Image.open(BytesIO(png)) as source, source.convert("RGB") as rgb:
            rgb.thumbnail((max_image_dim, max_image_dim), Image.Resampling.LANCZOS)
            encoded = BytesIO()
            rgb.save(encoded, "JPEG", quality=jpeg_quality)
            return encoded.getvalue()
