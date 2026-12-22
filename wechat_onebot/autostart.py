"""Per-user Windows startup registration for the bridge."""

import sys
from pathlib import Path

try:
    import winreg
except ImportError:  # Non-Windows platforms
    winreg = None


_RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
_VALUE_NAME = "WeChatOneBotBridge"


def default_autostart_command(root_dir: Path) -> str:
    root = root_dir.resolve()
    pythonw = Path(sys.executable).with_name("pythonw.exe")
    tray = root / "run_tray.pyw"
    if tray.is_file():
        return f'"{pythonw}" "{tray}" --autostart'
    return f'"{pythonw}" "{root / "run_gui.py"}" --autostart'


def get_autostart_status(root_dir: Path) -> dict:
    command = ""
    if winreg is not None:
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, _RUN_KEY) as key:
                value, _ = winreg.QueryValueEx(key, _VALUE_NAME)
                if isinstance(value, str):
                    command = value
        except FileNotFoundError:
            pass
    return {
        "supported": winreg is not None,
        "enabled": bool(command.strip()),
        "command": command,
        "expected_command": default_autostart_command(root_dir),
    }


def set_autostart(enabled: bool, root_dir: Path) -> dict:
    if not isinstance(enabled, bool):
        raise ValueError("enabled 必须是布尔值")
    if winreg is None:
        return get_autostart_status(root_dir)
    if enabled:
        command = default_autostart_command(root_dir)
        with winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, _RUN_KEY, 0, winreg.KEY_SET_VALUE) as key:
            winreg.SetValueEx(key, _VALUE_NAME, 0, winreg.REG_SZ, command)
    else:
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, _RUN_KEY, 0, winreg.KEY_SET_VALUE) as key:
                winreg.DeleteValue(key, _VALUE_NAME)
        except FileNotFoundError:
            pass
    return get_autostart_status(root_dir)
