"""What this machine's operating system supports in Deciplain, and how far each part has been tested.

"Implemented" means the platform layer has code for it here. Evidence is kept in four separate kinds, and only the
last counts as verification:
  - simulated: unit tests on Linux that pretend to be the system (fake system calls)
  - emulated: run under an emulation layer (for Windows: Wine), not the real system
  - ci: run on a hosted CI machine of that system
  - real-device: run on a real computer of that system by the owner or a tester
`verified_on` lists real devices only. Linux evidence: the 0.1.0-rc.1 clean-system checks (Debian 13 and 12, Ubuntu
24.04, Fedora 42) and daily use on Debian 13 with KDE Plasma. Update `EVIDENCE` only from a real report."""
from __future__ import annotations

from typing import Dict, List, Tuple

from backend.platform_support import LINUX, MACOS, PLATFORM_NAMES, WINDOWS, host_platform

LINUX_VERIFIED = "Debian 13, Debian 12, Ubuntu 24.04, Fedora 42"

EVIDENCE_LEVELS = ("simulated", "emulated", "ci", "real-device")

# feature -> {platform: (implemented, mechanism or the step that brings it)}
_FEATURES: Dict[str, Dict[str, Tuple[bool, str]]] = {
    "sandbox_candidate_code": {LINUX: (True, "bubblewrap"), MACOS: (True, "Seatbelt (sandbox-exec)"),
                               WINDOWS: (True, "AppContainer + Job Object")},
    "sandbox_external_agents": {LINUX: (True, "bubblewrap"),
                                MACOS: (True, "Seatbelt with outbound internet, loopback refused, no keychain "
                                              "(experimental: real-agent test pending)"),
                                WINDOWS: (False, "refused: an AppContainer isolates agents, but Codex cannot start "
                                                 "in one and Claude Code cannot run Git or Git Bash there (NUL, named "
                                                 "pipes, drive root; measured)")},
    "credential_store": {LINUX: (True, "Secret Service (KDE Wallet, GNOME Keyring)"), MACOS: (True, "login Keychain"),
                         WINDOWS: (True, "Windows Credential Manager")},
    "owner_only_files": {LINUX: (True, "POSIX permissions"), MACOS: (True, "POSIX permissions"),
                         WINDOWS: (True, "protected access lists")},
    "symlink_protection": {LINUX: (True, "O_NOFOLLOW"), MACOS: (True, "O_NOFOLLOW"),
                           WINDOWS: (True, "reparse-point checks before and after opening")},
    "file_locks": {LINUX: (True, "flock"), MACOS: (True, "flock"), WINDOWS: (True, "LockFileEx")},
    "background_workers": {LINUX: (True, "new session"), MACOS: (True, "new session"),
                           WINDOWS: (True, "detached process, own process group")},
    "launcher_pairing": {LINUX: (True, "Unix socket + SO_PEERCRED"), MACOS: (True, "Unix socket + LOCAL_PEERCRED"),
                         WINDOWS: (True, "owner-only named pipe + peer SID check")},
    "browser_window": {LINUX: (True, "Chromium --app or Firefox"), MACOS: (True, "Chromium --app or Firefox"),
                       WINDOWS: (True, "own window (Edge WebView2), else Chromium --app (Edge, Chrome, Brave, "
                                        "Vivaldi) or Firefox")},
    "folder_dialog": {LINUX: (True, "kdialog, zenity or the desktop portal"), MACOS: (True, "AppleScript choose folder"),
                      WINDOWS: (True, "system folder dialog (tkinter, else Windows Forms)")},
    "notifications": {LINUX: (True, "notify-send"), MACOS: (True, "AppleScript display notification"),
                      WINDOWS: (True, "toast notification")},
    "sign_in_window": {LINUX: (True, "Konsole or x-terminal-emulator"), MACOS: (False, "Terminal.app (Step X6)"),
                       WINDOWS: (False, "console window (Step X6)")},
}

# platform -> feature -> evidence kinds gathered so far. Never add "real-device" without a returned test report.
EVIDENCE: Dict[str, Dict[str, Tuple[str, ...]]] = {
    LINUX: {f: ("real-device",) for f, per in _FEATURES.items() if per[LINUX][0]},
    WINDOWS: {f: ("simulated",) for f, per in _FEATURES.items() if per[WINDOWS][0]},
    MACOS: {f: ("simulated",) for f, per in _FEATURES.items() if per[MACOS][0]},
}


def capabilities() -> List[Dict[str, object]]:
    plat = host_platform()
    out = []
    for feature, per in _FEATURES.items():
        implemented, mechanism = per.get(plat, (False, "not planned for this system"))
        evidence = EVIDENCE.get(plat, {}).get(feature, ()) if implemented else ()
        out.append({
            "feature": feature,
            "implemented": bool(implemented),
            "mechanism": mechanism,
            "evidence": list(evidence),
            "verified_on": LINUX_VERIFIED if (plat == LINUX and "real-device" in evidence) else "",
        })
    return out


def summary() -> Dict[str, object]:
    plat = host_platform()
    return {"platform": plat, "platform_name": PLATFORM_NAMES[plat], "features": capabilities(),
            "supported": plat == LINUX}
