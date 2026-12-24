"""Configuration management and Windows auto-start for ZMAX Pets."""
from __future__ import annotations

import copy
import json
import os
import sys
from pathlib import Path
from typing import Any

IS_WINDOWS = os.name == "nt" or sys.platform.startswith("win")
STARTUP_REG_PATH = r"Software\Microsoft\Windows\CurrentVersion\Run"
STARTUP_REG_NAME = "ZMAXPets"

WINDOW_HEADER = (
    "Put window offsets on the following lines in this order : "
    "x, y, width, height. No entry will default to 0."
)

DEFAULT_CONFIG: dict[str, Any] = {
    "language": "ar",
    "enabled_characters": ["Ayaka"],
    "custom_characters": [],
    "count_per_character": 1,
    "scale": 1.0,
    "speed": 1.0,
    "self_cloning": True,
    "auto_start_windows": False,
    "minimize_to_tray": True,
    "start_minimized": False,
    "auto_launch_pets": False,
}


def get_app_root() -> Path:
    """Resolve ZMAX Pets root directory whether running from source or frozen exe."""
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent.parent


class ConfigManager:
    def __init__(self, app_root: Path | None = None):
        self.app_root = app_root or get_app_root()
        self.config_path = self.app_root / "zmax_config.json"
        self.settings_props = self.app_root / "settings.properties"
        self.window_conf = self.app_root / "window.conf"
        self.titles_conf = self.app_root / "titles.conf"
        self.reminders_conf = self.app_root / "conf" / "reminders.properties"
        self.dialogues_conf = self.app_root / "conf" / "dialogues.conf"
        self.current_char_file = self.app_root / ".current_character"
        self.data: dict[str, Any] = self.load()

    def load(self) -> dict[str, Any]:
        cfg = copy.deepcopy(DEFAULT_CONFIG)
        if self.config_path.exists():
            try:
                loaded = json.loads(self.config_path.read_text(encoding="utf-8"))
                if isinstance(loaded, dict):
                    cfg.update(loaded)
            except Exception:
                pass
        else:
            # Seed from original Shimeji files if present
            if self.current_char_file.exists():
                cur = self.current_char_file.read_text(encoding="utf-8", errors="replace").strip()
                if cur:
                    cfg["enabled_characters"] = [cur]
            cfg["self_cloning"] = self.read_self_cloning_prop()

        # Clamp numeric fields
        cfg["count_per_character"] = max(1, min(10, int(cfg.get("count_per_character", 1))))
        cfg["scale"] = round(max(0.5, min(2.0, float(cfg.get("scale", 1.0)))), 2)
        cfg["speed"] = round(max(0.5, min(2.0, float(cfg.get("speed", 1.0)))), 2)
        if cfg.get("language") not in ("ar", "en"):
            cfg["language"] = "ar"
        if not isinstance(cfg.get("enabled_characters"), list):
            cfg["enabled_characters"] = ["Ayaka"]
        if not isinstance(cfg.get("custom_characters"), list):
            cfg["custom_characters"] = []
        return cfg

    def save(self) -> None:
        self.config_path.write_text(
            json.dumps(self.data, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        self.write_settings_props()
        enabled = self.data.get("enabled_characters", [])
        if enabled:
            try:
                self.current_char_file.write_text(enabled[0] + "\n", encoding="utf-8")
            except Exception:
                pass

    def reset_defaults(self) -> None:
        custom_keep = list(self.data.get("custom_characters", []))
        self.data = copy.deepcopy(DEFAULT_CONFIG)
        self.data["custom_characters"] = custom_keep
        self.save()
        self.write_window_conf(["0", "0", "0", "0"])
        set_windows_autostart(False, self.app_root)

    def read_self_cloning_prop(self) -> bool:
        if not self.settings_props.exists():
            return True
        try:
            for raw in self.settings_props.read_text(encoding="utf-8", errors="replace").splitlines():
                line = raw.strip()
                if line.lower().startswith("selfcloningenabled="):
                    return line.split("=", 1)[1].strip().lower() == "true"
        except Exception:
            pass
        return True

    def write_settings_props(self) -> None:
        lines = [
            f"selfCloningEnabled={'true' if self.data.get('self_cloning', True) else 'false'}",
            f"zmaxScale={self.data.get('scale', 1.0)}",
            f"zmaxSpeed={self.data.get('speed', 1.0)}",
            f"zmaxCount={self.data.get('count_per_character', 1)}",
        ]
        try:
            self.settings_props.write_text("\n".join(lines) + "\n", encoding="utf-8")
        except Exception:
            pass

    def read_window_conf(self) -> list[str]:
        vals = ["0", "0", "0", "0"]
        if not self.window_conf.exists():
            return vals
        try:
            lines = self.window_conf.read_text(encoding="utf-8", errors="replace").splitlines()
            nums = [l.strip() for l in lines[1:] if l.strip()]
            for i in range(min(4, len(nums))):
                vals[i] = nums[i]
        except Exception:
            pass
        return vals

    def write_window_conf(self, vals: list[str]) -> None:
        clean = [(str(v).strip() or "0") for v in vals[:4]]
        while len(clean) < 4:
            clean.append("0")
        content = WINDOW_HEADER + "\n" + "\n".join(clean) + "\n"
        self.window_conf.write_text(content, encoding="utf-8")

    def read_titles_conf(self) -> str:
        if not self.titles_conf.exists():
            return ""
        return self.titles_conf.read_text(encoding="utf-8", errors="replace")

    def write_titles_conf(self, text: str) -> None:
        self.titles_conf.write_text(text, encoding="utf-8")

    def read_reminders_conf(self) -> dict[str, Any]:
        data: dict[str, Any] = {
            "enabled": True,
            "soundEnabled": True,
            "notifySendEnabled": True,
            "randomIdleChatEnabled": True,
            "randomChatIntervalMinutes": 15,
            "bubbleDurationSeconds": 7,
            "water_minutes": 60,
            "rest_minutes": 45,
            "extra_lines": [],
        }
        if not self.reminders_conf.exists():
            return data
        try:
            for raw in self.reminders_conf.read_text(encoding="utf-8", errors="replace").splitlines():
                line = raw.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                k, v = k.strip(), v.strip()
                if k in ("enabled", "soundEnabled", "notifySendEnabled", "randomIdleChatEnabled"):
                    data[k] = v.lower() == "true"
                elif k in ("randomChatIntervalMinutes", "bubbleDurationSeconds"):
                    try:
                        data[k] = int(v)
                    except ValueError:
                        pass
                elif k == "interval.water_minutes":
                    try:
                        data["water_minutes"] = int(v)
                    except ValueError:
                        pass
                elif k == "interval.rest_minutes":
                    try:
                        data["rest_minutes"] = int(v)
                    except ValueError:
                        pass
                else:
                    data["extra_lines"].append(raw)
        except Exception:
            pass
        return data

    def write_reminders_conf(self, data: dict[str, Any]) -> None:
        lines = [
            "# ZMAX Pets Reminders & Speech Settings",
            f"enabled={'true' if data.get('enabled', True) else 'false'}",
            f"soundEnabled={'true' if data.get('soundEnabled', True) else 'false'}",
            f"notifySendEnabled={'true' if data.get('notifySendEnabled', True) else 'false'}",
            f"randomIdleChatEnabled={'true' if data.get('randomIdleChatEnabled', True) else 'false'}",
            f"randomChatIntervalMinutes={int(data.get('randomChatIntervalMinutes', 15))}",
            f"bubbleDurationSeconds={int(data.get('bubbleDurationSeconds', 7))}",
            f"interval.water_minutes={int(data.get('water_minutes', 60))}",
            f"interval.rest_minutes={int(data.get('rest_minutes', 45))}",
        ]
        for extra in data.get("extra_lines", []):
            lines.append(extra)
        self.reminders_conf.parent.mkdir(parents=True, exist_ok=True)
        self.reminders_conf.write_text("\n".join(lines) + "\n", encoding="utf-8")

    def read_dialogues_conf(self) -> str:
        if not self.dialogues_conf.exists():
            return ""
        return self.dialogues_conf.read_text(encoding="utf-8", errors="replace")

    def write_dialogues_conf(self, text: str) -> None:
        self.dialogues_conf.parent.mkdir(parents=True, exist_ok=True)
        self.dialogues_conf.write_text(text, encoding="utf-8")


def get_startup_command(app_root: Path) -> str:
    if getattr(sys, "frozen", False):
        return f'"{sys.executable}"'
    exe_candidate = app_root / "ZMAX_Pets.exe"
    if exe_candidate.exists():
        return f'"{exe_candidate}"'
    script = app_root / "zmax_pets_app.py"
    python_exe = sys.executable.replace("python.exe", "pythonw.exe")
    if not os.path.exists(python_exe):
        python_exe = sys.executable
    return f'"{python_exe}" "{script}"'


def set_windows_autostart(enabled: bool, app_root: Path) -> tuple[bool, str]:
    if not IS_WINDOWS:
        return False, "Windows only"
    try:
        import winreg
        with winreg.OpenKey(
            winreg.HKEY_CURRENT_USER,
            STARTUP_REG_PATH,
            0,
            winreg.KEY_SET_VALUE,
        ) as key:
            if enabled:
                winreg.SetValueEx(key, STARTUP_REG_NAME, 0, winreg.REG_SZ, get_startup_command(app_root))
            else:
                try:
                    winreg.DeleteValue(key, STARTUP_REG_NAME)
                except FileNotFoundError:
                    pass
        return True, ""
    except Exception as exc:
        return False, str(exc)


def is_windows_autostart_enabled() -> bool:
    if not IS_WINDOWS:
        return False
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, STARTUP_REG_PATH, 0, winreg.KEY_READ) as key:
            winreg.QueryValueEx(key, STARTUP_REG_NAME)
            return True
    except Exception:
        return False
