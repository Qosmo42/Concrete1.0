"""Volume, brightness, media keys and system info -- direct APIs, no GUI clicking."""
import time

import psutil


def _ok(msg, **extra):
    return {"success": True, "output": msg, **extra}


def _fail(msg):
    return {"success": False, "error": msg}


def _com_init():
    try:
        import comtypes
        comtypes.CoInitialize()
    except Exception:
        pass


def _endpoint_volume():
    from pycaw.pycaw import AudioUtilities, IAudioEndpointVolume
    speakers = AudioUtilities.GetSpeakers()
    if hasattr(speakers, "EndpointVolume"):                  # newer pycaw
        return speakers.EndpointVolume
    from ctypes import POINTER, cast
    from comtypes import CLSCTX_ALL
    interface = speakers.Activate(IAudioEndpointVolume._iid_, CLSCTX_ALL, None)   # older pycaw
    return cast(interface, POINTER(IAudioEndpointVolume))


def volume(action="set", level=None):
    """action: set | up | down | mute | unmute  (level 0-100; up/down default to 10)."""
    try:
        _com_init()
        ep = _endpoint_volume()
        cur = round(ep.GetMasterVolumeLevelScalar() * 100)
        action = (action or "set").lower()
        if action == "mute":
            ep.SetMute(1, None)
            return _ok("Muted")
        if action == "unmute":
            ep.SetMute(0, None)
            return _ok("Unmuted")
        step = int(float(level)) if level not in (None, "") else None
        if action == "up":
            new = cur + (step if step is not None else 10)
        elif action == "down":
            new = cur - (step if step is not None else 10)
        else:
            if step is None:
                return _fail("What volume level (0 to 100)?")
            new = step
        new = max(0, min(100, new))
        ep.SetMute(0, None)
        ep.SetMasterVolumeLevelScalar(new / 100, None)
        actual = round(ep.GetMasterVolumeLevelScalar() * 100)
        if abs(actual - new) > 2:
            return _fail(f"I tried to set {new} percent but it reads {actual}.")
        return _ok(f"Volume is now {actual} percent")
    except Exception as e:
        return _fail(f"Couldn't change the volume: {e}")


def brightness(action="set", level=None):
    """action: set | up | down (level 0-100; up/down default to 10)."""
    try:
        import screen_brightness_control as sbc
        cur = sbc.get_brightness()[0]
        action = (action or "set").lower()
        step = int(float(level)) if level not in (None, "") else None
        if action == "up":
            new = cur + (step if step is not None else 10)
        elif action == "down":
            new = cur - (step if step is not None else 10)
        else:
            if step is None:
                return _fail("What brightness level (0 to 100)?")
            new = step
        new = max(0, min(100, new))
        sbc.set_brightness(new)
        time.sleep(0.3)
        actual = sbc.get_brightness()[0]
        return _ok(f"Brightness is now {actual} percent")
    except Exception as e:
        return _fail(f"Couldn't change the brightness: {e}")


def media(action):
    """action: play_pause | next | previous"""
    keys = {"play_pause": "playpause", "pause": "playpause", "play": "playpause",
            "next": "nexttrack", "previous": "prevtrack", "prev": "prevtrack"}
    key = keys.get((action or "").lower())
    if not key:
        return _fail("Media action must be play_pause, next or previous.")
    try:
        import pyautogui
        pyautogui.press(key)
        return _ok(f"Sent {action}")
    except Exception as e:
        return _fail(f"Couldn't send the media key: {e}")


def system_info(what="all"):
    what = (what or "all").lower()
    parts = []
    try:
        if what in ("battery", "all"):
            b = psutil.sensors_battery()
            if b:
                parts.append(f"Battery {round(b.percent)} percent, {'charging' if b.power_plugged else 'on battery'}")
            elif what == "battery":
                return _fail("No battery detected.")
        if what in ("ram", "memory", "all"):
            m = psutil.virtual_memory()
            parts.append(f"RAM {m.percent} percent used, {m.available // 2**30} GB free")
        if what in ("cpu", "all"):
            parts.append(f"CPU {psutil.cpu_percent(interval=0.5)} percent busy")
        if what in ("disk", "storage", "all"):
            d = psutil.disk_usage(os_root())
            parts.append(f"Disk {d.percent} percent used, {d.free // 2**30} GB free")
    except Exception as e:
        return _fail(str(e))
    return _ok(". ".join(parts)) if parts else _fail("Ask for battery, ram, cpu or disk.")


def os_root():
    import os
    return os.path.abspath(os.sep)
