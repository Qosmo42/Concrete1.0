"""Writes the GitHub release notes for one version: its CHANGELOG section, then what to download and how far each
platform has been verified. Used by .github/workflows/release.yml.

    python packaging/release_notes.py VERSION REPOSITORY [signed|unsigned] > notes.md

"signed" is passed only after the workflow verified the Windows installer's Authenticode signature and timestamp.

Fails when CHANGELOG.md has no section for VERSION, so a release cannot go out without notes."""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://deciplain.boussen.me"


def changelog_section(version: str, text: str) -> str:
    m = re.search(rf"^## {re.escape(version)}\b[^\n]*\n(.*?)(?=^## |\Z)", text, flags=re.M | re.S)
    if not m:
        raise SystemExit(f"CHANGELOG.md has no section for {version}")
    return m.group(1).strip()


def notes(version: str, repo: str, windows_signing: str = "unsigned") -> str:
    section = changelog_section(version, (ROOT / "CHANGELOG.md").read_text(encoding="utf-8"))
    pre = "-" in version
    lines = [
        f"**Deciplain {version}**" + (" is a prerelease." if pre else "."),
        "",
        section,
        "",
        "## Downloads",
        "",
        "| Computer | File | Status |",
        "|---|---|---|",
        f"| Windows 10 and 11 (64-bit) | `Deciplain-{version}-windows-x64-experimental-setup.exe` | "
        + ("Experimental |" if windows_signing == "signed" else "Experimental, **unsigned** installer |"),
        f"| macOS 11+ on Apple Silicon | `Deciplain-{version}-macos-arm64-experimental.dmg` | Experimental |",
        f"| macOS 11+ on Intel | `Deciplain-{version}-macos-x86_64-experimental.dmg` | Experimental |",
        f"| Linux x86-64 | `deciplain-{version}.tar.gz` | {'Release candidate' if pre else 'Supported'} |",
        "",
        "**Experimental** means the build passed Deciplain's automated checks on GitHub's hosted machines, but has not",
        "yet been verified on real desktops. Windows: security mechanisms (owner-only access lists, local pipe, credential",
        "store, processes), its own window, then install, start, stop and uninstall with your data kept. macOS: mechanism checks (peer",
        "check, locks, links, Keychain), then the app from the disk image starts and stops. AI-written code changes run",
        "there in a native sandbox (AppContainer and Job Object, Seatbelt) after an isolation probe. On macOS coding",
        "agents run experimentally in a Seatbelt sandbox with internet access only; on Windows they stay refused.",
        "Deciplain never runs either without a verified sandbox.",
        "",
        *(["The Windows installer is code-signed: free code signing provided by SignPath.io, certificate by SignPath",
           "Foundation (the publisher shown by Windows). Windows SmartScreen may still warn while the new release builds",
           "reputation. The macOS app is not signed with an Apple Developer ID yet, so macOS warns on first use."]
          if windows_signing == "signed" else
          ["**The Windows installer is unsigned**, and the macOS app has no Apple Developer ID signature, so Windows and",
           "macOS warn on first use."]),
        "Check each file against `SHA256SUMS.txt` (below) before running it. Build provenance attestations are",
        f"published for every file (`gh attestation verify <file> --repo {repo}`); they show where and how a file was",
        "built, and do not replace operating-system code signing.",
        "",
        "## Known limitations",
        "",
        "- Windows and macOS builds are experimental: checked on GitHub's hosted machines only, not yet on real desktops.",
        "  Deciplain does not claim full support for either system.",
        "- Validation of this version on real devices is still pending.",
        "- On Windows, Deciplain's own window needs the Microsoft Edge WebView2 Runtime, which is part of Windows 11 and",
        "  normally present on Windows 10. Without it, Deciplain opens in a browser window. On Linux and macOS it always",
        "  opens in a window of an installed browser.",
        "- Coding agents are not available on Windows: Codex and Claude Code cannot run inside an AppContainer",
        "  (Windows refuses them `NUL`, Node.js's named pipes and the drive root), and Deciplain does not loosen",
        "  security settings for the whole computer to allow it.",
        "- Coding agents and their sign-in on macOS are experimental: the real commands start in the sandbox on",
        "  GitHub's hosted machines, but no signed-in Codex or Claude Code run has been tested on a real Mac yet. Claude",
        "  Code signs in inside the sandbox; saving a real sign-in there is untested. The sign-in you made in Claude",
        "  Code itself is in your Keychain, which Deciplain does not read, so connect a separate account.",
        "- On macOS, the memory limit for AI-written code is enforced by Deciplain's measurement (four times a second), not",
        "  by the kernel, and the process limit counts all of your processes, not only the run's.",
        "- On macOS, a coding agent cannot reach services on your own Mac but can reach other devices on your local",
        "  network. AI-written code has no network at all, so a project whose tests start a local server fails",
        "  verification there.",
        *(["- The Windows uninstaller is not signed yet; the installer is."] if windows_signing == "signed" else
          ["- The Windows installer is not code-signed: SmartScreen may show \"Windows protected your PC\". Choose",
           "  **More info** → **Run anyway** only for the file you checked. Never turn off SmartScreen or Defender."]),
        "- The macOS app is ad-hoc signed, not notarized: the first start needs **Open Anyway** in System Settings →",
        "  Privacy & Security, once.",
        "- 64-bit x86 only on Windows and Linux (no ARM builds yet).",
        "- Deciplain itself is free and sets no limits; AI usage is billed only by the provider you choose, and a local",
        "  model needs none.",
        "",
        f"Install guides: {SITE}/download/ · Platform support: {SITE}/reference/platform-support/ · "
        f"Report a problem: https://github.com/{repo}/issues",
    ]
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    if len(sys.argv) not in (3, 4) or (len(sys.argv) == 4 and sys.argv[3] not in ("signed", "unsigned")):
        raise SystemExit(__doc__)
    sys.stdout.write(notes(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) == 4 else "unsigned"))
