"""Deciplain doctor: what this computer has, what is missing, and how to get it, in plain words.

Run `python3 -m backend.doctor` (or `--json`). The same report is served at GET /api/orchestrator/system/diagnostics.

It only looks. It never contacts an AI provider, never reads or prints a key, never opens a keyring item, never starts
a sign-in, and never installs anything. Missing optional parts are reported as optional: Deciplain starts without an
AI provider, without connected accounts and without Notion.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from typing import Any, Dict, List, Mapping, Optional
from backend.platform_support import LINUX, host_platform, is_posix
from backend.platform_support.desktop import desktop_session_available

REPO_ROOT = Path(__file__).resolve().parent.parent

# How to get each external tool. Official sources only; Deciplain never runs these commands itself.
INSTALL_HINTS: Dict[str, str] = {
    "codex": "Install Codex from OpenAI's official instructions (https://github.com/openai/codex), e.g. npm install -g @openai/codex",
    "claude": "Install Claude Code from Anthropic's official instructions: https://code.claude.com/docs/en/setup",
    "agy": "Install the Antigravity CLI from Google's official documentation: https://antigravity.google/docs",
    "bwrap": "Install bubblewrap from your distribution (Debian/Ubuntu: sudo apt install bubblewrap; Fedora: sudo dnf install bubblewrap).",
    "folder_picker": "Install kdialog (KDE) or zenity (GNOME and others), or xdg-desktop-portal with your desktop's "
                     "portal backend. Without a dialog, register a folder from a terminal: "
                     "deciplain cli project register --workspace <folder> ... (from a source checkout: "
                     "python3 -m integration.operator_cli project register ...)",
    "own_window": "Install the Microsoft Edge WebView2 Runtime from Microsoft (free), then open Deciplain again.",
    "browser": "Install a Chromium-based browser (Google Chrome, Chromium, Brave, Microsoft Edge or Vivaldi) or Firefox.",
    "secret_service": "Use a desktop with a Secret Service keyring (KDE Wallet or GNOME Keyring), or give keys through "
                      "environment variables named in each provider's settings (for headless use).",
    "git": "Install git from your distribution (Debian/Ubuntu: sudo apt install git; Fedora: sudo dnf install git).",
    "terminal": "Install Konsole or any terminal providing x-terminal-emulator (only needed for sign-in with a code).",
}


def _check(cid: str, area: str, status: str, title: str, detail: str = "", fix: str = "",
           needed_for: str = "") -> Dict[str, str]:
    return {"id": cid, "area": area, "status": status, "title": title, "detail": detail, "fix": fix, "needed_for": needed_for}


def _version_of(binary: str) -> Optional[str]:
    """`--version` of a CLI known to print only its version. Never used to sign in or run anything else."""
    try:
        out = subprocess.run([binary, "--version"], capture_output=True, text=True, timeout=8, stdin=subprocess.DEVNULL,
                             env={k: v for k, v in os.environ.items() if not k.endswith(("_API_KEY", "_TOKEN"))})
        line = (out.stdout or out.stderr or "").strip().splitlines()
        return line[0][:80] if line else None
    except Exception:
        return None


def _portal_present() -> bool:
    """Whether the freedesktop portal can show a folder dialog. Asks the session bus only."""
    try:
        from backend.desktop_portal import portal_available

        return portal_available()
    except Exception:
        return False


def _secret_service_status() -> Dict[str, str]:
    """Is a Secret Service keyring present on the session bus? Asks the bus only; never opens or unlocks anything.
    Windows and macOS: the system's own store, which is always there for a signed-in user (not opened here)."""
    if host_platform() != LINUX:
        from backend.platform_support.secrets import keyring_backend_name

        name = keyring_backend_name()
        if name == "none":
            return _check("keyring", "security", "missing", "No supported system keyring on this system", "",
                          "Give keys through environment variables.", "storing provider keys")
        return _check("keyring", "security", "ok", f"System keyring: {name}",
                      "Keys are kept there for your Windows or macOS account (not opened by this check).")
    if importlib.util.find_spec("dbus") is None:
        return _check("keyring", "security", "missing", "System keyring support is not installed",
                      "Python's D-Bus module (python3-dbus) is missing, so keys cannot be stored in the keyring.",
                      "Install python3-dbus from your distribution, or use environment variables for keys.",
                      "storing provider keys and the Notion token")
    if not os.environ.get("DBUS_SESSION_BUS_ADDRESS"):
        return _check("keyring", "security", "warning", "No desktop session bus",
                      "Deciplain is not running inside a desktop session, so the system keyring cannot be reached.",
                      INSTALL_HINTS["secret_service"], "storing provider keys")
    try:
        import dbus  # type: ignore

        bus = dbus.SessionBus()
        dbus_iface = dbus.Interface(bus.get_object("org.freedesktop.DBus", "/org/freedesktop/DBus"), "org.freedesktop.DBus")
        names = set(str(n) for n in dbus_iface.ListNames()) | set(str(n) for n in dbus_iface.ListActivatableNames())
        if "org.freedesktop.secrets" in names:
            return _check("keyring", "security", "ok", "System keyring available",
                          "A Secret Service keyring is present (KDE Wallet, GNOME Keyring or compatible).")
        return _check("keyring", "security", "warning", "No Secret Service keyring on this desktop",
                      "Keys cannot be kept in a keyring here. Give them through environment variables instead, or install one.",
                      INSTALL_HINTS["secret_service"], "storing provider keys")
    except Exception:
        return _check("keyring", "security", "warning", "The session bus could not be asked",
                      "The desktop session bus did not answer, so the keyring cannot be used. Environment variables still work.",
                      INSTALL_HINTS["secret_service"], "storing provider keys")


def _git_status() -> Dict[str, str]:
    if shutil.which("git"):
        return _check("git", "agents", "ok", "git is installed")
    return _check("git", "agents", "missing", "git is missing",
                  "Coding agents check a project's git state before and after they work; projects that use git need it.",
                  INSTALL_HINTS["git"], "running coding agents on git projects")


def _sandbox_status() -> Dict[str, str]:
    bwrap = shutil.which("bwrap")
    if not bwrap:
        return _check("sandbox", "agents", "missing", "Sandbox for coding agents is missing (bubblewrap)",
                      "Codex, Claude Code and Antigravity only ever run inside a bubblewrap sandbox. Without it they stay off; "
                      "everything else works.", INSTALL_HINTS["bwrap"], "running coding agents")
    try:
        r = subprocess.run([bwrap, "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "--unshare-pid",
                            "--unshare-net", "--die-with-parent", "true"], capture_output=True, text=True, timeout=10)
        if r.returncode == 0:
            return _check("sandbox", "agents", "ok", "Sandbox for coding agents works (bubblewrap)")
        return _check("sandbox", "agents", "warning", "bubblewrap is installed but cannot create a sandbox",
                      (r.stderr or "").strip()[:200],
                      "Unprivileged user namespaces may be disabled on this system (for example by an AppArmor policy). "
                      "See your distribution's bubblewrap notes.", "running coding agents")
    except Exception as exc:
        return _check("sandbox", "agents", "warning", "bubblewrap could not be tested", type(exc).__name__, "", "running coding agents")


def _platform_status() -> Dict[str, str]:
    from backend.platform_support.capabilities import summary

    info = summary()
    missing = [f["feature"].replace("_", " ") for f in info["features"] if not f["implemented"]]
    if info["supported"]:
        return _check("platform", "application", "ok", f"{info['platform_name']} is supported")
    return _check("platform", "application", "warning", f"{info['platform_name']} support is in development",
                  "Not available here yet: " + ", ".join(missing) + ". Anything that needs a sandbox is refused, never "
                  "run without one.", "", "running coding agents and model-written code")


def run_diagnostics(*, state_root: Optional[Path] = None, keyring: Any = None, operational: Any = None,
                    environ: Mapping[str, str] = os.environ, probe_versions: bool = True) -> Dict[str, Any]:
    from integration.runtime_config import default_state_root, load_operational_config

    checks: List[Dict[str, str]] = []
    # --- application
    py = sys.version_info
    checks.append(_check("python", "application", "ok" if py >= (3, 11) else "missing",
                         f"Python {py.major}.{py.minor}.{py.micro}", "Deciplain is tested with Python 3.13 on Linux x86-64.",
                         "" if py >= (3, 11) else "Use Python 3.11 or newer.", "starting Deciplain"))
    missing_pkgs = [m for m in ("fastapi", "uvicorn", "pydantic", "requests", "httpx") if importlib.util.find_spec(m) is None]
    checks.append(_check("python_packages", "application", "missing" if missing_pkgs else "ok",
                         "Python packages" + (f" missing: {', '.join(missing_pkgs)}" if missing_pkgs else " installed"), "",
                         "pip install -r requirements.txt" if missing_pkgs else "", "starting Deciplain"))
    dist = REPO_ROOT / "frontend" / "dist" / "index.html"
    checks.append(_check("frontend", "application", "ok" if dist.is_file() else "missing",
                         "User interface " + ("built" if dist.is_file() else "not built"), "",
                         "" if dist.is_file() else "Build it once: cd frontend && npm ci && npm run build", "starting Deciplain"))
    # --- state
    sroot = Path(state_root).expanduser().resolve() if state_root is not None else default_state_root(environ)
    if sroot.exists() and not is_posix():  # Windows: the folder's real access list
        from backend.platform_support.file_security import owner_only_problem

        writable = os.access(sroot, os.W_OK)
        try:
            problem = owner_only_problem(sroot)
        except Exception as exc:
            problem = f"cannot be checked ({exc})"
        checks.append(_check("state", "application", "ok" if writable and problem is None else "warning",
                             "State folder ready" if writable else "State folder is not writable",
                             f"{sroot} (" + ("private to you" if problem is None else f"also open to: {problem}") + ")",
                             "" if problem is None else "Deciplain makes it private at its next start; or remove the extra access in its Security settings.",
                             "starting Deciplain"))
    elif sroot.exists():
        mode = sroot.stat().st_mode & 0o777
        writable = os.access(sroot, os.W_OK)
        checks.append(_check("state", "application", "ok" if writable and mode & 0o077 == 0 else "warning",
                             "State folder ready" if writable else "State folder is not writable", f"{sroot} (mode {mode:o})",
                             "" if mode & 0o077 == 0 else f"chmod 700 {sroot}", "starting Deciplain"))
    else:
        checks.append(_check("state", "application", "info", "State folder will be created at first start", str(sroot)))
    # The local sign-in channel is a Unix socket. When the state folder's path is too long for one (Linux: 107 bytes,
    # macOS: 103), it lives in a private per-user folder instead; only when even that cannot fit is it missing.
    if is_posix():
        from backend.platform_support.local_ipc import private_socket_path, socket_path_limit

        try:
            sock = private_socket_path(sroot, "launcher.sock", create=False)
            if sock.parent != sroot:
                checks.append(_check("state_path_length", "application", "info",
                                     "Local socket kept outside the state folder",
                                     f"The state folder path is too long for a local socket ({socket_path_limit()} bytes "
                                     f"at most), so it is kept in the private folder {sock.parent}."))
        except (OSError, PermissionError) as exc:
            checks.append(_check("state_path_length", "application", "missing", "State folder path is too long",
                                 f"No place for Deciplain's local socket: {exc}",
                                 "Use a shorter state folder, e.g. the default one.", "starting Deciplain"))
    # --- desktop
    has_display = desktop_session_available(environ)
    checks.append(_check("desktop", "desktop", "ok" if has_display else "info",
                         "Desktop session detected" if has_display else "No desktop session in this environment",
                         "" if has_display else "Fine for a server; the app window and folder dialog need a desktop session."))
    from backend.desktop_window import runtime_status
    from backend.orchestrator_launcher import find_app_window_browser, find_separate_profile_browser

    own = runtime_status()
    if own["available"]:
        checks.append(_check("own_window", "desktop", "ok", f"Deciplain's own window: {own['engine']} {own['version']}"))
    elif own["engine"]:  # a system with an own window, on a computer that lacks its web view
        checks.append(_check("own_window", "desktop", "info", "Deciplain opens in a browser window here", own["reason"],
                             INSTALL_HINTS["own_window"], "Deciplain's own window"))
    browser = find_app_window_browser()
    firefox = None if browser else find_separate_profile_browser()
    if own["available"] and not browser and not firefox:
        checks.append(_check("browser", "desktop", "info", "No supported browser for a separate window",
                             "Not needed while Deciplain's own window works."))
    elif browser:
        checks.append(_check("browser", "desktop", "ok", f"App window browser: {Path(browser).name}"))
    elif firefox:
        checks.append(_check("browser", "desktop", "ok", f"Window browser: {Path(firefox).name}",
                             "Opens in a window with its own clean profile (Firefox has no app-window mode)."))
    else:
        checks.append(_check("browser", "desktop", "missing", "No supported browser for Deciplain's window", "",
                             INSTALL_HINTS["browser"], "opening Deciplain's window"))
    picker = (shutil.which("kdialog") or shutil.which("zenity")) if host_platform() == LINUX else None
    if host_platform() != LINUX:
        checks.append(_check("folder_picker", "desktop", "ok", "Folder dialog: the system's own folder dialog"))
    elif picker:
        checks.append(_check("folder_picker", "desktop", "ok", f"Folder dialog: {Path(picker).name}"))
    elif has_display and _portal_present():
        checks.append(_check("folder_picker", "desktop", "ok", "Folder dialog: desktop portal",
                             "The desktop's own folder dialog, through xdg-desktop-portal."))
    else:
        checks.append(_check("folder_picker", "desktop", "missing", "No desktop folder dialog", "",
                             INSTALL_HINTS["folder_picker"], "choosing project folders"))
    checks.append(_secret_service_status())
    # --- intelligence
    op = operational if operational is not None else load_operational_config(sroot)
    summary = op.summary()
    for role, info in summary["roles"].items():
        label = {"luna": "Coordinating role (Guide)", "sol": "Engineering role (Architect)"}[role]
        if info["configured"]:
            status = "ok" if info["live_transport_available"] else "warning"
            detail = f"{info['provider_label']} · {info['model_id']}" + (" · experimental" if info["experimental"] else "")
            checks.append(_check(f"role_{role}", "intelligence", status, f"{label}: configured", detail,
                                 "" if info["live_transport_available"] else "This provider type cannot be called by this version yet."))
        else:
            checks.append(_check(f"role_{role}", "intelligence", "info", f"{label}: not configured",
                                 "Optional to start. Conversations with this role begin once a provider and model are chosen.",
                                 "Open Settings → AI providers, add a provider (online, custom or local) and choose a model for this role.", "conversations"))
    for d in summary["diagnostics"]:
        if d["code"] in ("CONFIG_SIGNATURE_INVALID", "CONFIG_INVALID", "CONFIG_UNREADABLE"):
            checks.append(_check("intelligence_config", "intelligence", "error", "Intelligence configuration not used",
                                 d["message"], d["fix"]))
    for p in summary["providers"]:
        cred = p["credential_source"]
        if not p["credential_required"]:
            detail = "No key needed."
        elif cred == "environment":
            prof = op.profiles.get(p["id"]) or {}
            var = (prof.get("credential") or {}).get("env_var") or ""
            detail = f"Key from environment variable {var}: " + ("set" if (environ.get(var) or "").strip() else "not set")
        else:
            detail = "Key is read from the system keyring when needed (not opened by this check)."
        checks.append(_check(f"provider_{p['id']}", "intelligence", "info", f"Provider {p['label']}", f"{p['origin']} · {detail}"))
    # --- agents (optional)
    checks.append(_sandbox_status())
    checks.append(_git_status())
    checks.append(_platform_status())
    for binary, label in (("codex", "Codex"), ("claude", "Claude Code"), ("agy", "Antigravity CLI")):
        path = shutil.which(binary)
        if path:
            ver = _version_of(path) if (probe_versions and binary in ("codex", "claude")) else None
            checks.append(_check(f"agent_{binary}", "agents", "ok", f"{label} found", (ver or path)))
        else:
            checks.append(_check(f"agent_{binary}", "agents", "info", f"{label} not installed (optional)",
                                 "Needed only if you want to use it as a coding agent.",
                                 INSTALL_HINTS[binary], f"using {label} as a coding agent"))
    term = (shutil.which("konsole") or shutil.which("x-terminal-emulator")) if host_platform() == LINUX else None
    checks.append(_check("terminal", "agents", "ok" if term else "info",
                         f"Terminal for sign-in with a code: {Path(term).name}" if term else "No terminal for sign-in with a code",
                         "Browser sign-in does not need it.", "" if term else INSTALL_HINTS["terminal"]))
    # --- integrations (optional)
    notion_env = bool((environ.get("DECIPLAIN_NOTION_TOKEN") or "").strip())
    checks.append(_check("notion", "integrations", "info", "Notion (optional)",
                         "Token given through DECIPLAIN_NOTION_TOKEN." if notion_env else
                         "Not needed to use Deciplain. To use it, create a token in your own Notion account "
                         "(https://www.notion.so/developers/tokens or an internal integration), give it access to your "
                         "pages, then store it in the keyring with: python3 -m integration.operator_cli notion connect",
                         "", "using Notion tasks"))
    # --- benchmark archive (owner installations only)
    from integration.freeze_selection import MANIFEST_PATH

    checks.append(_check("benchmark_archive", "application", "info",
                         "Benchmark archive present (private evidence; not needed to run)" if MANIFEST_PATH.is_file()
                         else "No benchmark archive (normal for new installations)"))
    blocking = [c for c in checks if c["status"] in ("missing", "error") and c["needed_for"] in ("starting Deciplain", "")
                and c["area"] == "application"]
    return {
        "ready_to_start": not blocking,
        "state_root": str(sroot),
        "intelligence": {"origin": summary["origin"], "roles": summary["roles"]},
        "checks": checks,
    }


_SYMBOL = {"ok": "✓", "info": "·", "warning": "!", "missing": "✗", "error": "✗"}


def format_report(rep: Dict[str, Any]) -> str:
    lines = [f"Deciplain doctor — state folder: {rep['state_root']}", ""]
    area_titles = {"application": "Application", "desktop": "Desktop", "security": "Security", "intelligence": "Intelligence",
                   "agents": "Coding agents (optional)", "integrations": "Integrations (optional)"}
    for area, title in area_titles.items():
        rows = [c for c in rep["checks"] if c["area"] == area]
        if not rows:
            continue
        lines.append(title)
        for c in rows:
            lines.append(f"  {_SYMBOL.get(c['status'], '?')} {c['title']}" + (f" — {c['detail']}" if c["detail"] else ""))
            if c["fix"] and c["status"] != "ok":
                lines.append(f"      → {c['fix']}")
        lines.append("")
    lines.append("Ready to start." if rep["ready_to_start"] else "Not ready to start: fix the items marked ✗ under Application.")
    return "\n".join(lines)


def main(argv: Optional[List[str]] = None) -> int:
    p = argparse.ArgumentParser(description="Check what Deciplain needs on this computer. Changes nothing.")
    p.add_argument("--state-root", default=None, help="State folder to check (default: the one Deciplain would use).")
    p.add_argument("--json", action="store_true", help="Print the report as JSON.")
    p.add_argument("--no-version-probe", action="store_true", help="Do not run `--version` of installed coding agents.")
    a = p.parse_args(argv)
    rep = run_diagnostics(state_root=Path(a.state_root) if a.state_root else None, probe_versions=not a.no_version_probe)
    try:  # a console or file with a narrow code page (Windows cp1252) shows "?" for ✓/✗ instead of failing
        sys.stdout.reconfigure(errors="replace")
    except (AttributeError, ValueError):
        pass
    print(json.dumps(rep, indent=2) if a.json else format_report(rep))
    return 0 if rep["ready_to_start"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
