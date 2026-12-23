"""Screenshot capture and OCR for full-screen / region translation."""

from __future__ import annotations

import json
import subprocess

from .capture import CaptureError

SCREENSHOT_TIMEOUT_S = 15
SLURP_TIMEOUT_S = 120
OCR_TIMEOUT_S = 60
DEFAULT_OCR_LANG = "chi_sim+eng"


def capture_screen(region: bool = False, runner=None) -> bytes | None:
    """Return PNG bytes for the focused output or a slurped region.

    Returns None when the user cancels the region selection.
    """
    run = runner or subprocess.run
    if region:
        selection = _run(run, ["slurp"], SLURP_TIMEOUT_S, "框选截图", allow_cancel=True)
        if selection is None:
            return None
        geometry = _decode(selection.stdout).strip()
        if not geometry:
            return None
        args = ["grim", "-g", geometry, "-"]
    else:
        output = _focused_output_name(run)
        args = ["grim", "-o", output, "-"] if output else ["grim", "-"]
    result = _run(run, args, SCREENSHOT_TIMEOUT_S, "截图")
    png = _bytes(result.stdout)
    if not png:
        raise CaptureError("empty", "截图内容为空")
    return png


def ocr_image(png: bytes, runner=None, lang: str = DEFAULT_OCR_LANG) -> str:
    """Run the system `ocr` CLI on PNG bytes and return recognized text."""
    run = runner or subprocess.run
    try:
        result = run(
            ["ocr", "--lang", lang, "-"],
            input=png,
            capture_output=True,
            timeout=OCR_TIMEOUT_S,
            check=False,
        )
    except FileNotFoundError as exc:
        raise CaptureError(
            "missing_dependency",
            "找不到 ocr 命令；请在仓库里运行 ./extras/install.sh 安装",
        ) from exc
    except subprocess.TimeoutExpired as exc:
        raise CaptureError("timeout", "OCR 超时") from exc
    except OSError as exc:
        raise CaptureError("system", f"OCR 启动失败: {exc}") from exc
    text = _decode(result.stdout).strip()
    if result.returncode == 0:
        if not text:
            raise CaptureError("empty", "没有识别到文字")
        return text
    detail = _decode(result.stderr).strip()
    if result.returncode == 3:
        raise CaptureError("empty", detail or "没有识别到文字")
    if result.returncode == 2:
        raise CaptureError("ocr", detail or "OCR 参数或依赖错误")
    raise CaptureError(
        "ocr",
        detail or f"OCR 失败（退出码 {result.returncode}）",
    )


def _focused_output_name(run) -> str | None:
    try:
        result = run(
            ["niri", "msg", "-j", "focused-output"],
            capture_output=True,
            timeout=1,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None
    if result.returncode != 0:
        return None
    try:
        payload = json.loads(_decode(result.stdout))
    except (json.JSONDecodeError, CaptureError):
        return None
    name = payload.get("name") if isinstance(payload, dict) else None
    return name if isinstance(name, str) and name else None


def _run(run, args: list[str], timeout_s: int, subject: str, allow_cancel: bool = False):
    try:
        result = run(args, capture_output=True, timeout=timeout_s, check=False)
    except FileNotFoundError as exc:
        raise CaptureError("missing_dependency", f"找不到 {args[0]}，请安装对应工具") from exc
    except subprocess.TimeoutExpired as exc:
        raise CaptureError("timeout", f"{subject}超时") from exc
    except OSError as exc:
        raise CaptureError("system", f"{subject}失败: {exc}") from exc
    if allow_cancel and result.returncode == 1:
        return None
    if result.returncode != 0:
        detail = _decode(result.stderr).strip()
        raise CaptureError("system", f"{subject}失败" + (f": {detail}" if detail else ""))
    return result


def _bytes(output: object) -> bytes:
    if isinstance(output, bytes):
        return output
    if isinstance(output, str):
        return output.encode("utf-8")
    return b""


def _decode(output: object) -> str:
    if isinstance(output, bytes):
        return output.decode("utf-8", errors="replace")
    if isinstance(output, str):
        return output
    return ""
