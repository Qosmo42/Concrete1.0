"""User-space Windows Core Audio (WASAPI) per-process session monitor via ctypes COM.

Reuses the documented Windows Core Audio COM interface GUIDs and vtable contracts
(cf. AndreMiras/pycaw, MIT License) without external COM codegen packages.
"""

from __future__ import annotations

import ctypes
import uuid
from dataclasses import dataclass, field
from typing import Literal

import psutil

try:
    from ctypes import wintypes
except ImportError:  # pragma: no cover - non-Windows fallback
    wintypes = None  # type: ignore[assignment]

_COINIT_MULTITHREADED = 0x0
_RPC_E_CHANGED_MODE = 0x80010106
_CLSCTX_ALL = 23
_DEVICE_STATE_ACTIVE = 1
_E_FLOW_RENDER = 0
_E_FLOW_CAPTURE = 1

_CLSID_MMDEVICE_ENUMERATOR = "{BCDE0395-E52F-467C-8E3D-C4579291692E}"
_IID_IMMDEVICE_ENUMERATOR = "{A95664D2-9614-4F35-A746-DE8DB63617E6}"
_IID_IAUDIO_SESSION_MANAGER2 = "{77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F}"
_IID_IAUDIO_SESSION_CONTROL2 = "{BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D}"
_IID_IAUDIO_METER_INFORMATION = "{C02216F6-8C67-4B5B-9D00-D008E73E0064}"

AUDIO_SESSION_STATE_INACTIVE = 0
AUDIO_SESSION_STATE_ACTIVE = 1
AUDIO_SESSION_STATE_EXPIRED = 2


@dataclass(frozen=True, slots=True)
class AudioSessionInfo:
    """Single WASAPI audio session bound to a process."""

    pid: int
    process_name: str
    flow: Literal["render", "capture"]
    state: int
    peak: float


@dataclass(frozen=True, slots=True)
class CoreAudioSnapshot:
    """Point-in-time snapshot of Windows Core Audio render and capture sessions."""

    render_sessions: list[AudioSessionInfo] = field(default_factory=list)
    capture_sessions: list[AudioSessionInfo] = field(default_factory=list)
    available: bool = True
    error: str | None = None

    def active_render_processes(self) -> set[str]:
        """Return process names with an active render audio session."""
        return {
            s.process_name.lower()
            for s in self.render_sessions
            if s.state == AUDIO_SESSION_STATE_ACTIVE and s.process_name
        }

    def active_capture_processes(self) -> set[str]:
        """Return process names with an active capture audio session."""
        return {
            s.process_name.lower()
            for s in self.capture_sessions
            if s.state == AUDIO_SESSION_STATE_ACTIVE and s.process_name
        }

    def max_render_peak(self, process_name: str) -> float:
        """Return highest active render peak level [0.0, 1.0] for process_name."""
        target = process_name.lower()
        peaks = [
            s.peak
            for s in self.render_sessions
            if s.process_name.lower() == target and s.state == AUDIO_SESSION_STATE_ACTIVE
        ]
        return max(peaks, default=0.0)

    def max_capture_peak(self, process_name: str) -> float:
        """Return highest active capture peak level [0.0, 1.0] for process_name."""
        target = process_name.lower()
        peaks = [
            s.peak
            for s in self.capture_sessions
            if s.process_name.lower() == target and s.state == AUDIO_SESSION_STATE_ACTIVE
        ]
        return max(peaks, default=0.0)

    def has_any_session(self, process_name: str) -> bool:
        """Return True if process_name holds any active or inactive audio session."""
        target = process_name.lower()
        return any(
            s.process_name.lower() == target and s.state != AUDIO_SESSION_STATE_EXPIRED
            for s in (*self.render_sessions, *self.capture_sessions)
        )


if wintypes is not None:

    class _GUID(ctypes.Structure):
        _fields_ = [
            ("Data1", wintypes.DWORD),
            ("Data2", wintypes.WORD),
            ("Data3", wintypes.WORD),
            ("Data4", ctypes.c_ubyte * 8),
        ]

    def _make_guid(guid_str: str) -> _GUID:
        parsed = uuid.UUID(guid_str)
        return _GUID(
            parsed.fields[0],
            parsed.fields[1],
            parsed.fields[2],
            (ctypes.c_ubyte * 8)(*parsed.bytes[8:]),
        )

    def _com_call(ptr: ctypes.c_void_p, vtbl_idx: int, restype: object, *argtypes: object):
        vtbl = ctypes.cast(ptr, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p)))[0]
        fn_type = ctypes.WINFUNCTYPE(restype, ctypes.c_void_p, *argtypes)
        return fn_type(vtbl[vtbl_idx])

    def _com_release(ptr: ctypes.c_void_p | None) -> None:
        if ptr is not None and ptr.value:
            try:
                _com_call(ptr, 2, wintypes.ULONG)(ptr)
            except Exception:
                pass


def _resolve_pid_name(pid: int, cache: dict[int, str]) -> str:
    if pid <= 0:
        return ""
    cached = cache.get(pid)
    if cached is not None:
        return cached
    try:
        name = psutil.Process(pid).name().lower()
    except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
        name = ""
    cache[pid] = name
    return name


def enumerate_core_audio_sessions() -> CoreAudioSnapshot:
    """Enumerate active WASAPI render and capture sessions per process cleanly."""
    if not hasattr(ctypes, "windll") or wintypes is None:
        return CoreAudioSnapshot(available=False, error="Windows COM unavailable.")

    ole32 = ctypes.windll.ole32
    hr_init = int(ole32.CoInitializeEx(None, _COINIT_MULTITHREADED))
    should_uninit = hr_init in (0, 1)
    if hr_init < 0 and (hr_init & 0xFFFFFFFF) != _RPC_E_CHANGED_MODE:
        return CoreAudioSnapshot(available=False, error=f"CoInitializeEx failed: 0x{hr_init & 0xFFFFFFFF:08X}")

    clsid_enum = _make_guid(_CLSID_MMDEVICE_ENUMERATOR)
    iid_enum = _make_guid(_IID_IMMDEVICE_ENUMERATOR)
    iid_mgr2 = _make_guid(_IID_IAUDIO_SESSION_MANAGER2)
    iid_ctl2 = _make_guid(_IID_IAUDIO_SESSION_CONTROL2)
    iid_meter = _make_guid(_IID_IAUDIO_METER_INFORMATION)

    enum_ptr = ctypes.c_void_p()
    render_sessions: list[AudioSessionInfo] = []
    capture_sessions: list[AudioSessionInfo] = []
    pid_cache: dict[int, str] = {}
    any_activated = False
    last_error: str | None = None

    try:
        hr = int(
            ole32.CoCreateInstance(
                ctypes.byref(clsid_enum),
                None,
                _CLSCTX_ALL,
                ctypes.byref(iid_enum),
                ctypes.byref(enum_ptr),
            )
        )
        if hr != 0 or not enum_ptr.value:
            return CoreAudioSnapshot(available=False, error=f"CoCreateInstance failed: 0x{hr & 0xFFFFFFFF:08X}")

        for flow_id, flow_label, target_list in (
            (_E_FLOW_RENDER, "render", render_sessions),
            (_E_FLOW_CAPTURE, "capture", capture_sessions),
        ):
            coll_ptr = ctypes.c_void_p()
            try:
                hr_coll = int(
                    _com_call(
                        enum_ptr,
                        3,
                        ctypes.c_long,
                        wintypes.UINT,
                        wintypes.DWORD,
                        ctypes.POINTER(ctypes.c_void_p),
                    )(enum_ptr, flow_id, _DEVICE_STATE_ACTIVE, ctypes.byref(coll_ptr))
                )
                if hr_coll != 0 or not coll_ptr.value:
                    continue

                dev_count = wintypes.UINT()
                _com_call(coll_ptr, 3, ctypes.c_long, ctypes.POINTER(wintypes.UINT))(
                    coll_ptr, ctypes.byref(dev_count)
                )

                for dev_idx in range(int(dev_count.value)):
                    dev_ptr = ctypes.c_void_p()
                    mgr_ptr = ctypes.c_void_p()
                    se_ptr = ctypes.c_void_p()
                    try:
                        hr_item = int(
                            _com_call(
                                coll_ptr,
                                4,
                                ctypes.c_long,
                                wintypes.UINT,
                                ctypes.POINTER(ctypes.c_void_p),
                            )(coll_ptr, dev_idx, ctypes.byref(dev_ptr))
                        )
                        if hr_item != 0 or not dev_ptr.value:
                            continue

                        hr_act = int(
                            _com_call(
                                dev_ptr,
                                3,
                                ctypes.c_long,
                                ctypes.POINTER(_GUID),
                                wintypes.DWORD,
                                ctypes.c_void_p,
                                ctypes.POINTER(ctypes.c_void_p),
                            )(dev_ptr, ctypes.byref(iid_mgr2), _CLSCTX_ALL, None, ctypes.byref(mgr_ptr))
                        )
                        if hr_act != 0 or not mgr_ptr.value:
                            last_error = f"IAudioSessionManager2 unavailable: 0x{hr_act & 0xFFFFFFFF:08X}"
                            continue

                        any_activated = True
                        hr_se = int(
                            _com_call(mgr_ptr, 5, ctypes.c_long, ctypes.POINTER(ctypes.c_void_p))(
                                mgr_ptr, ctypes.byref(se_ptr)
                            )
                        )
                        if hr_se != 0 or not se_ptr.value:
                            continue

                        sess_count = ctypes.c_int()
                        _com_call(se_ptr, 3, ctypes.c_long, ctypes.POINTER(ctypes.c_int))(
                            se_ptr, ctypes.byref(sess_count)
                        )
                        for sess_idx in range(int(sess_count.value)):
                            ctl_ptr = ctypes.c_void_p()
                            ctl2_ptr = ctypes.c_void_p()
                            meter_ptr = ctypes.c_void_p()
                            try:
                                hr_sess = int(
                                    _com_call(
                                        se_ptr,
                                        4,
                                        ctypes.c_long,
                                        ctypes.c_int,
                                        ctypes.POINTER(ctypes.c_void_p),
                                    )(se_ptr, sess_idx, ctypes.byref(ctl_ptr))
                                )
                                if hr_sess != 0 or not ctl_ptr.value:
                                    continue

                                state = ctypes.c_int(AUDIO_SESSION_STATE_INACTIVE)
                                _com_call(ctl_ptr, 3, ctypes.c_long, ctypes.POINTER(ctypes.c_int))(
                                    ctl_ptr, ctypes.byref(state)
                                )

                                pid = wintypes.DWORD(0)
                                hr_q2 = int(
                                    _com_call(
                                        ctl_ptr,
                                        0,
                                        ctypes.c_long,
                                        ctypes.POINTER(_GUID),
                                        ctypes.POINTER(ctypes.c_void_p),
                                    )(ctl_ptr, ctypes.byref(iid_ctl2), ctypes.byref(ctl2_ptr))
                                )
                                if hr_q2 == 0 and ctl2_ptr.value:
                                    _com_call(ctl2_ptr, 14, ctypes.c_long, ctypes.POINTER(wintypes.DWORD))(
                                        ctl2_ptr, ctypes.byref(pid)
                                    )

                                peak = ctypes.c_float(0.0)
                                hr_qm = int(
                                    _com_call(
                                        ctl_ptr,
                                        0,
                                        ctypes.c_long,
                                        ctypes.POINTER(_GUID),
                                        ctypes.POINTER(ctypes.c_void_p),
                                    )(ctl_ptr, ctypes.byref(iid_meter), ctypes.byref(meter_ptr))
                                )
                                if hr_qm == 0 and meter_ptr.value:
                                    _com_call(meter_ptr, 3, ctypes.c_long, ctypes.POINTER(ctypes.c_float))(
                                        meter_ptr, ctypes.byref(peak)
                                    )

                                proc_name = _resolve_pid_name(int(pid.value), pid_cache)
                                if proc_name:
                                    target_list.append(
                                        AudioSessionInfo(
                                            pid=int(pid.value),
                                            process_name=proc_name,
                                            flow=flow_label,  # type: ignore[arg-type]
                                            state=int(state.value),
                                            peak=round(float(peak.value), 5),
                                        )
                                    )
                            finally:
                                _com_release(meter_ptr)
                                _com_release(ctl2_ptr)
                                _com_release(ctl_ptr)
                    finally:
                        _com_release(se_ptr)
                        _com_release(mgr_ptr)
                        _com_release(dev_ptr)
            finally:
                _com_release(coll_ptr)

        return CoreAudioSnapshot(
            render_sessions=render_sessions,
            capture_sessions=capture_sessions,
            available=any_activated,
            error=None if any_activated else last_error,
        )
    except Exception as exc:
        return CoreAudioSnapshot(available=False, error=str(exc))
    finally:
        _com_release(enum_ptr)
        if should_uninit:
            try:
                ole32.CoUninitialize()
            except Exception:
                pass
