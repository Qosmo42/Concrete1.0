from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import subprocess
import tarfile
import zipfile
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

_TEXT_SUFFIXES = {
    ".conf",
    ".env",
    ".example",
    ".json",
    ".log",
    ".md",
    ".py",
    ".toml",
    ".txt",
    ".xml",
    ".yaml",
    ".yml",
}
_PATTERNS = {
    "api_key": re.compile(r"\b(?:sk|ak)-[A-Za-z0-9_-]{20,}\b"),
    "access_key_id": re.compile(r"\b(?:AKIA[0-9A-Z]{16}|LTAI[A-Za-z0-9]{12,})\b"),
    "jwt": re.compile(r"\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{12,}\b"),
    "private_key": re.compile(
        r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----\s+"
        r"[A-Za-z0-9+/=\r\n]{80,}",
    ),
    "signed_url": re.compile(
        r"(?i)(?:[?&](?:signature|x-amz-signature|x-oss-signature|"
        r"ossaccesskeyid)=)[^&\s\"']{8,}"
    ),
    "runtime_token": re.compile(
        r"(?i)(?:boot|dev)[_-]?(?:session|token)\s*[:=]\s*[\"']?"
        r"[A-Za-z0-9._~-]{16,}"
    ),
    "developer_absolute_path": re.compile(r"(?i)\b[A-Z]:\\(?:Users|code|实习)\\[^\r\n\"']+"),
}
_SAFE_BACKUP = re.compile(
    r"^(?:(?:knowledge-vault-backup|protection)-[0-9]{8}T[0-9]{6}Z-"
    r"[0-9a-f]{32}|[0-9a-f-]{36})\.kvb$"
)
_SAFE_EXPORT = re.compile(r"^export-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{32}\.kve$")


def _run(*arguments: str, cwd: Path) -> bytes:
    return subprocess.check_output(arguments, cwd=cwd, stderr=subprocess.DEVNULL)


def _is_text(path: str) -> bool:
    name = Path(path).name
    return Path(path).suffix.lower() in _TEXT_SUFFIXES or name.startswith(".env")


def _is_synthetic_fixture(path: str) -> bool:
    normalized = path.replace("\\", "/")
    return "/tests/" in f"/{normalized}" or normalized.endswith("scripts/run_d15_security_scan.py")


def _scan_text(
    *,
    scope: str,
    path: str,
    text: str,
    violations: list[dict[str, object]],
    fixtures: Counter[str],
) -> None:
    for category, pattern in _PATTERNS.items():
        for match in pattern.finditer(text):
            if _is_synthetic_fixture(path):
                fixtures[category] += 1
                continue
            fingerprint = hashlib.sha256(match.group(0).encode("utf-8")).hexdigest()[:12]
            violations.append(
                {
                    "scope": scope,
                    "path": path.replace("\\", "/"),
                    "category": category,
                    "fingerprint": fingerprint,
                }
            )


def _tracked_files(root: Path) -> list[str]:
    return [
        item.decode("utf-8")
        for item in _run(
            "git",
            "ls-files",
            "--cached",
            "--others",
            "--exclude-standard",
            "-z",
            cwd=root,
        ).split(b"\0")
        if item
    ]


def _scan_current(
    root: Path,
    violations: list[dict[str, object]],
    fixtures: Counter[str],
) -> int:
    count = 0
    for relative in _tracked_files(root):
        path = root / relative
        if not path.is_file() or not _is_text(relative):
            continue
        count += 1
        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            continue
        _scan_text(
            scope="git_current",
            path=relative,
            text=text,
            violations=violations,
            fixtures=fixtures,
        )
    return count


def _scan_recent(
    root: Path,
    violations: list[dict[str, object]],
    fixtures: Counter[str],
    limit: int,
) -> tuple[int, int]:
    commits = (
        _run("git", "rev-list", f"--max-count={limit}", "HEAD", cwd=root)
        .decode("ascii")
        .splitlines()
    )
    files_scanned = 0
    for commit in commits:
        archive = _run("git", "archive", "--format=tar", commit, cwd=root)
        with tarfile.open(fileobj=io.BytesIO(archive), mode="r:") as bundle:
            for member in bundle.getmembers():
                if not member.isfile() or not _is_text(member.name):
                    continue
                stream = bundle.extractfile(member)
                if stream is None:
                    continue
                try:
                    text = stream.read().decode("utf-8")
                except UnicodeDecodeError:
                    continue
                files_scanned += 1
                _scan_text(
                    scope=f"git_recent:{commit[:12]}",
                    path=member.name,
                    text=text,
                    violations=violations,
                    fixtures=fixtures,
                )
    return len(commits), files_scanned


def _scan_runtime_files(
    root: Path,
    violations: list[dict[str, object]],
    fixtures: Counter[str],
) -> dict[str, int]:
    scopes = {
        "release": root / "release",
        "reports": root / "backend" / "reports",
    }
    counts: dict[str, int] = {}
    for scope, directory in scopes.items():
        counts[scope] = 0
        if not directory.exists():
            continue
        for path in directory.rglob("*"):
            if not path.is_file() or not _is_text(path.name):
                continue
            counts[scope] += 1
            try:
                text = path.read_text(encoding="utf-8")
            except UnicodeDecodeError:
                continue
            _scan_text(
                scope=scope,
                path=path.relative_to(root).as_posix(),
                text=text,
                violations=violations,
                fixtures=fixtures,
            )
    log_files = [*root.glob("*.log"), *(root / "backend").glob("*.log")]
    counts["logs"] = len(log_files)
    for path in log_files:
        _scan_text(
            scope="logs",
            path=path.relative_to(root).as_posix(),
            text=path.read_text(encoding="utf-8", errors="replace"),
            violations=violations,
            fixtures=fixtures,
        )
    archive_count = 0
    archive_member_count = 0
    release_root = root / "release"
    for archive_path in [*release_root.rglob("*.zip"), *release_root.rglob("*.whl")]:
        archive_count += 1
        with zipfile.ZipFile(archive_path) as archive:
            for member in archive.infolist():
                if member.is_dir() or not _is_text(member.filename):
                    continue
                try:
                    text = archive.read(member).decode("utf-8")
                except UnicodeDecodeError:
                    continue
                archive_member_count += 1
                _scan_text(
                    scope=f"release_archive:{archive_path.name}",
                    path=member.filename,
                    text=text,
                    violations=violations,
                    fixtures=fixtures,
                )
    counts["release_archives"] = archive_count
    counts["release_archive_text_members"] = archive_member_count
    return counts


def _artifact_filename_violations(root: Path) -> list[dict[str, str]]:
    findings: list[dict[str, str]] = []
    ignored_parts = {".codex-tmp", ".venv", "node_modules", "target", ".git"}
    for extension, pattern in (("*.kvb", _SAFE_BACKUP), ("*.kve", _SAFE_EXPORT)):
        for path in root.rglob(extension):
            if ignored_parts.intersection(path.parts):
                continue
            if not pattern.fullmatch(path.name):
                findings.append(
                    {
                        "path": path.relative_to(root).as_posix(),
                        "category": "unsafe_artifact_filename",
                    }
                )
    return findings


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--recent-commits", type=int, default=20)
    arguments = parser.parse_args()
    root = Path(__file__).resolve().parents[2]
    violations: list[dict[str, object]] = []
    fixtures: Counter[str] = Counter()
    current_count = _scan_current(root, violations, fixtures)
    commit_count, recent_count = _scan_recent(
        root,
        violations,
        fixtures,
        arguments.recent_commits,
    )
    runtime_counts = _scan_runtime_files(root, violations, fixtures)
    violations.extend(_artifact_filename_violations(root))
    env_ignored = subprocess.run(
        ["git", "check-ignore", "-q", "backend/.env"],
        cwd=root,
        check=False,
    ).returncode == 0 and "backend/.env" not in _tracked_files(root)
    if not env_ignored:
        violations.append(
            {"scope": "configuration", "path": "backend/.env", "category": "env_not_ignored"}
        )
    result = {
        "schema_version": 1,
        "executed_at": datetime.now(UTC).isoformat(),
        "status": "passed" if not violations else "failed",
        "scanned": {
            "git_current_text_files": current_count,
            "git_recent_commits": commit_count,
            "git_recent_text_blobs": recent_count,
            **runtime_counts,
        },
        "local_env_ignored_and_untracked": env_ignored,
        "synthetic_test_fixture_candidates": dict(sorted(fixtures.items())),
        "violations": violations,
        "matched_content_included": False,
    }
    arguments.report.parent.mkdir(parents=True, exist_ok=True)
    arguments.report.write_text(
        json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )
    print(json.dumps(result, ensure_ascii=False, sort_keys=True))
    raise SystemExit(0 if not violations else 1)


if __name__ == "__main__":
    main()
