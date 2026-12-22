"""Windows application launching, window management, and desktop UI automation."""

from __future__ import annotations

import os
import platform
import subprocess
from pathlib import Path
from typing import List


def open_application(target: str) -> str:
    """Open an application, file, folder, or URL on Windows (e.g., 'notepad', 'calc', 'chrome', 'C:\\...')."""
    sys_name = platform.system().lower()
    try:
        if sys_name == "windows":
            os.startfile(target)  # type: ignore[attr-defined]
            return f"Launched '{target}' on Windows."
        elif sys_name == "darwin":
            subprocess.Popen(["open", target])
            return f"Launched '{target}' on macOS."
        else:
            subprocess.Popen(["xdg-open", target])
            return f"Launched '{target}' on Linux."
    except Exception as exc:
        return f"Error launching '{target}': {exc}"


def list_open_windows() -> str:
    """List titles of currently open desktop windows."""
    try:
        import pygetwindow as gw

        titles = [t.strip() for t in gw.getAllTitles() if t and t.strip()]
        if not titles:
            return "No titled windows found."
        return "Open windows:\n" + "\n".join(f"- {t}" for t in titles[:50])
    except Exception as exc:
        return f"Unable to list windows in this environment: {exc}"


def focus_window(title_substring: str) -> str:
    """Bring an open window matching title_substring to the foreground."""
    try:
        import pygetwindow as gw

        matches = [w for w in gw.getAllWindows() if title_substring.lower() in (w.title or "").lower()]
        if not matches:
            return f"No open window matching '{title_substring}'."
        win = matches[0]
        if win.isMinimized:
            win.restore()
        win.activate()
        return f"Focused window: '{win.title}'"
    except Exception as exc:
        return f"Error focusing window '{title_substring}': {exc}"


def take_screenshot(save_path: str = "screenshots/desktop.png") -> str:
    """Capture a screenshot of the desktop and save it to disk."""
    try:
        import pyautogui

        out = Path(save_path).expanduser().resolve()
        out.parent.mkdir(parents=True, exist_ok=True)
        img = pyautogui.screenshot()
        img.save(str(out))
        return f"Saved desktop screenshot to '{out}' ({img.width}x{img.height})."
    except Exception as exc:
        return f"Error taking screenshot: {exc}"


def mouse_click(x: int, y: int, button: str = "left", clicks: int = 1) -> str:
    """Click the mouse at screen coordinates (x, y)."""
    try:
        import pyautogui

        pyautogui.click(x=x, y=y, button=button, clicks=clicks)
        return f"Clicked {button} button {clicks}x at ({x}, {y})."
    except Exception as exc:
        return f"Error clicking at ({x}, {y}): {exc}"


def type_text(text: str, press_enter: bool = False) -> str:
    """Type text at the current cursor focus using keyboard simulation."""
    try:
        import pyautogui

        pyautogui.write(text, interval=0.02)
        if press_enter:
            pyautogui.press("enter")
        return f"Typed {len(text)} character(s)" + (" and pressed Enter." if press_enter else ".")
    except Exception as exc:
        return f"Error typing text: {exc}"


def press_hotkey(keys: List[str]) -> str:
    """Press a keyboard shortcut combination, e.g. ['ctrl', 'c'] or ['win', 'r']."""
    try:
        import pyautogui

        pyautogui.hotkey(*keys)
        return f"Pressed hotkey: {' + '.join(keys)}"
    except Exception as exc:
        return f"Error pressing hotkey {keys}: {exc}"
