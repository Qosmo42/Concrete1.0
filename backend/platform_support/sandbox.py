"""Which isolation may run model-written code and external coding agents on this machine.

Linux: bubblewrap for both. Windows: an AppContainer inside a Job Object (`sandbox_windows`); macOS: Seatbelt
(`sandbox_macos`). On macOS coding agents get the same sandbox with outbound internet (`agent_sandbox`), and only after
its isolation check has passed on this computer; that is experimental until real agents have been tested on real
computers. On Windows coding agents are refused: the AppContainer isolates them, but Codex and Claude Code cannot run
inside one (AGENTS_UNSUPPORTED). Every sandbox must pass its own isolation probe before anything runs in it, and nothing
ever runs without isolation."""
from __future__ import annotations

from backend.platform_support import LINUX, MACOS, WINDOWS, PlatformFeatureUnavailable, host_platform

CANDIDATE_CODE = "running model-written code"
EXTERNAL_AGENTS = "external coding agents"

_PLANNED = {"windows": "a Windows sandbox (AppContainer with a Job Object)", "macos": "a macOS sandbox (Seatbelt)",
            "other": "a sandbox for this system"}
_AGENTS_REFUSED = "Coding agents are refused here, never run without isolation. {reason}"

# Systems whose sandbox isolates coding agents but cannot run them. Measured on Windows Server 2025 in Deciplain's CI
# (22 Dec 2026), each inside the agent AppContainer: NUL cannot be opened (its access list has no entry for app
# containers); named pipes may only be created under \\.\pipe\LOCAL\ (Node.js uses \\?\pipe\uv\); the root of the
# system drive cannot be read. So Codex (Node.js) stops at start-up ("EPERM ... lstat 'C:\\'"). Claude Code's own
# program starts and reads its profile there, but Git stops at once ("could not open '/dev/null'", which is NUL) and
# Git Bash cannot start (its runtime may not create its shared objects), so it could not run commands or use Git.
# Changing those access lists would change the whole computer's security settings, which Deciplain does not do.
AGENTS_UNSUPPORTED = {
    WINDOWS: ("Windows does not let programs in an AppContainer open NUL, create the named pipes Node.js uses or read "
              "the root of the system drive. Codex stops at start-up there, and Claude Code starts but cannot run Git "
              "or Git Bash, so neither can work in Deciplain's Windows sandbox. Allowing it would weaken the whole "
              "computer's security settings."),
}


def _native_module(plat: str):
    """The native sandbox module for model-written code on this system, or None where it cannot run."""
    if plat == WINDOWS:
        from backend.platform_support import sandbox_windows as mod
    elif plat == MACOS:
        from backend.platform_support import sandbox_macos as mod
    else:
        return None
    return mod if mod.available() else None


def isolation_backend(purpose: str) -> str:
    """The sandbox to use for `purpose` ('bubblewrap', 'appcontainer' or 'seatbelt'), or PlatformFeatureUnavailable.
    Callers still run that sandbox's isolation self-check before anything executes."""
    plat = host_platform()
    if plat == LINUX:
        return "bubblewrap"
    native = _native_module(plat)
    if purpose == CANDIDATE_CODE and native is not None:
        return native.NAME
    if purpose == EXTERNAL_AGENTS and plat in AGENTS_UNSUPPORTED:
        raise PlatformFeatureUnavailable(purpose, _AGENTS_REFUSED.format(reason=AGENTS_UNSUPPORTED[plat]))
    if purpose == EXTERNAL_AGENTS and native is not None:
        from backend.platform_support import agent_sandbox

        try:
            agent_sandbox.require_agent_isolation()  # a probe in exactly the agent sandbox; again after any failure
        except agent_sandbox.AgentSandboxError as exc:
            raise PlatformFeatureUnavailable(purpose, _AGENTS_REFUSED.format(reason=exc)) from None
        return native.NAME
    raise PlatformFeatureUnavailable(
        purpose,
        f"It needs {_PLANNED[plat]} that passes Deciplain's isolation checks; until then it is refused, never run "
        "without isolation.",
    )


def candidate_sandbox_module():
    """The module that runs model-written code here: `run(binds, argv, timeout, chdir, env)`. Raises
    PlatformFeatureUnavailable where there is none."""
    name = isolation_backend(CANDIDATE_CODE)
    if name == "bubblewrap":
        from integration import candidate_sandbox

        return candidate_sandbox
    return _native_module(host_platform())


def is_native_sandbox(module) -> bool:
    """True only for Deciplain's own Windows and macOS sandbox modules (compared by identity, so that a replaced or
    mocked sandbox can never vouch for itself)."""
    from backend.platform_support import sandbox_macos, sandbox_windows

    return module is sandbox_windows or module is sandbox_macos


def unisolated_test_runs_allowed() -> bool:
    """Test harnesses may run stand-in agents without bubblewrap on Linux only; never on a platform without a sandbox."""
    return host_platform() == LINUX
