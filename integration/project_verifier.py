"""Minimal Project-Specific Isolated Verification Contract & Bubblewrap Verifier.

Keeps the frozen TaskForge Oracle v2.0.0 (`advanced_benchmark/harness_v2/`) completely
unchanged as benchmark evidence while reusing its proven bubblewrap sandbox primitive
(`sandbox.run`: no network, no host secrets, dropped Linux capabilities, rlimits).

Treats all model outputs and repository content strictly as untrusted data:
  - Extracts proposed file updates without executing any model-supplied commands.
  - Enforces strict path allowlists, forbidden paths, and path-traversal rejection.
  - Runs static security scans over every proposed file before executing tests.
  - Refuses to run anything unless a probe shows that the sandbox really isolates, and blocks process, network
    and native-code use by generated code inside the sandbox (see `candidate_isolation`).
  - Executes only contract-authorized test & regression commands inside bubblewrap
    against a temporary isolated copy of the workspace.
  - Never manually repairs candidate patches; failed verification leaves the real
    workspace completely untouched.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import fnmatch
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sys
import tempfile
import uuid
from typing import Any, Dict, List, Optional, Sequence, Tuple

from integration.candidate_isolation import (
    CAPABILITIES,
    IsolationUnavailable,
    is_python_file,
    isolation_problems,
    prepare_guard,
    read_guard_report,
    scan_generated_python,
)

REPO_DIR = Path(__file__).resolve().parent.parent  # this source tree, wherever it is installed
HARNESS_V2_DIR = REPO_DIR / "advanced_benchmark" / "harness_v2"

DEFAULT_EXCLUDE_PATHS: Tuple[str, ...] = (
    ".git",
    "__pycache__",
    "node_modules",
    ".pytest_cache",
    ".venv",
    "*.db*",
    "dist",
    "build",
    "*.pyc",
)

_GLOB_CHARS = frozenset({"*", "?", "["})


def _normalize_contract_path(raw_path: str, *, field_name: str, allow_glob: bool = False) -> Tuple[str, bool]:
    """Validates and normalizes a relative contract path or glob pattern."""
    if not isinstance(raw_path, str):
        raise ValueError(f"INVALID_CONTRACT_PATH: {field_name} entry must be a string, got {type(raw_path).__name__}")
    p = raw_path.strip().replace("\\", "/")
    if not p or "\x00" in p or p.startswith("/"):
        raise ValueError(f"UNSAFE_CONTRACT_PATH: {field_name} rejects empty/absolute/NUL path {raw_path!r}")
    while p.startswith("./"):
        p = p[2:]
    trailing_slash = p.endswith("/")
    pn = p.rstrip("/")
    if not pn or ".." in Path(pn).parts or pn.startswith("/"):
        raise ValueError(f"UNSAFE_CONTRACT_PATH: {field_name} rejects traversal path {raw_path!r}")
    if not allow_glob and any(ch in pn for ch in _GLOB_CHARS):
        raise ValueError(f"UNSAFE_CONTRACT_PATH: {field_name} does not permit glob wildcards in {raw_path!r}")
    return pn, trailing_slash


def _paths_overlap(path_a: str, path_b: str) -> bool:
    """Returns True if two normalized relative paths are identical or one is a prefix directory of the other."""
    a = path_a.strip().replace("\\", "/").lstrip("./").rstrip("/")
    b = path_b.strip().replace("\\", "/").lstrip("./").rstrip("/")
    if not a or not b:
        return False
    return a == b or a.startswith(b + "/") or b.startswith(a + "/")


def path_matches_exclude_patterns(
    rel_path: str,
    exclude_paths: Sequence[str],
    *,
    is_dir: bool = False,
) -> bool:
    """Deterministically evaluates whether a normalized relative path matches any exclude pattern.

    Conventions:
      - Bare names/globs without '/' (e.g. 'node_modules', '.git', '*.db*', 'dist') match ANY path segment.
      - Patterns with '/' (trailing like 'advanced_benchmark/' or nested like 'frontend/node_modules/')
        are anchored relative to the workspace root and match the path itself or any descendant.
    """
    norm = (rel_path or "").strip().replace("\\", "/")
    while norm.startswith("./"):
        norm = norm[2:]
    norm = norm.rstrip("/")
    if not norm:
        return False
    parts = norm.split("/")
    for raw_pat in exclude_paths:
        pat = str(raw_pat).strip().replace("\\", "/")
        while pat.startswith("./"):
            pat = pat[2:]
        dir_only = pat.endswith("/")
        pn = pat.rstrip("/")
        if not pn:
            continue
        if "/" not in pn and not dir_only:
            if any(fnmatch.fnmatchcase(seg, pn) for seg in parts):
                return True
        else:
            if any(ch in pn for ch in _GLOB_CHARS):
                if fnmatch.fnmatchcase(norm, pn):
                    return True
                for i in range(1, len(parts) + 1):
                    if fnmatch.fnmatchcase("/".join(parts[:i]), pn):
                        return True
            else:
                if norm == pn or norm.startswith(pn + "/"):
                    return True
    return False


def _validate_symlink_inside_workspace(
    ws_real: Path,
    link_path: Path,
    rel_link: str,
    exclude_paths: Sequence[str],
) -> Path:
    """Validates that a symlink does not escape workspace_dir, break, loop, or expose an excluded path."""
    real_target = Path(os.path.realpath(str(link_path)))
    ws_prefix = str(ws_real) + os.sep
    if str(real_target) != str(ws_real) and not str(real_target).startswith(ws_prefix):
        raise PermissionError(
            f"UNSAFE_SYMLINK_OUTSIDE_WORKSPACE: {rel_link!r} resolves outside workspace root."
        )
    if real_target == ws_real:
        raise PermissionError(f"SYMLINK_LOOP_REJECTED: {rel_link!r} resolves to workspace root.")
    if not real_target.exists():
        raise PermissionError(f"BROKEN_SYMLINK_REJECTED: {rel_link!r} target does not exist.")
    target_rel = real_target.relative_to(ws_real).as_posix()
    if path_matches_exclude_patterns(target_rel, exclude_paths, is_dir=real_target.is_dir()):
        raise PermissionError(
            f"EXCLUDED_PATH_SYMLINK_BYPASS: symlink {rel_link!r} targets excluded path {target_rel!r}."
        )
    return real_target


def resolve_contained_workspace_path(
    workspace_dir: Path,
    rel_path: str,
    *,
    exclude_paths: Sequence[str] = DEFAULT_EXCLUDE_PATHS,
    allow_missing: bool = False,
) -> Path:
    """Resolves a relative path inside workspace_dir while enforcing traversal, symlink, and exclusion checks."""
    if not isinstance(rel_path, str):
        raise PermissionError(f"PATH_TRAVERSAL_REJECTED: path must be string, got {type(rel_path).__name__}")
    raw = rel_path.strip().replace("\\", "/")
    if not raw or "\x00" in raw or raw.startswith("/"):
        raise PermissionError(f"PATH_TRAVERSAL_REJECTED: unsafe or absolute path {rel_path!r}")
    while raw.startswith("./"):
        raw = raw[2:]
    norm = raw.rstrip("/")
    if not norm or ".." in Path(norm).parts or norm.startswith("/"):
        raise PermissionError(f"PATH_TRAVERSAL_REJECTED: path traversal rejected for {rel_path!r}")
    if path_matches_exclude_patterns(norm, exclude_paths, is_dir=raw.endswith("/")):
        raise PermissionError(f"EXCLUDED_PATH_ACCESS_DENIED: {norm!r} matches exclude_paths")

    ws_real = workspace_dir.resolve()
    cur = ws_real
    parts = norm.split("/")
    for idx, part in enumerate(parts):
        cur = cur / part
        sub_rel = "/".join(parts[: idx + 1])
        if path_matches_exclude_patterns(sub_rel, exclude_paths, is_dir=(idx < len(parts) - 1)):
            raise PermissionError(f"EXCLUDED_PATH_ACCESS_DENIED: {sub_rel!r} matches exclude_paths")
        if cur.is_symlink():
            _validate_symlink_inside_workspace(ws_real, cur, sub_rel, exclude_paths)
        elif not cur.exists():
            if allow_missing:
                candidate = (ws_real / norm).resolve(strict=False)
                if not str(candidate).startswith(str(ws_real) + os.sep):
                    raise PermissionError(f"PATH_TRAVERSAL_REJECTED: {rel_path!r} escapes workspace")
                return ws_real / norm
            raise FileNotFoundError(f"Workspace path not found: {norm!r}")

    resolved = cur.resolve()
    if resolved != ws_real and not str(resolved).startswith(str(ws_real) + os.sep):
        raise PermissionError(f"PATH_TRAVERSAL_REJECTED: {rel_path!r} escapes workspace root")
    resolved_rel = resolved.relative_to(ws_real).as_posix()
    if path_matches_exclude_patterns(resolved_rel, exclude_paths, is_dir=resolved.is_dir()):
        raise PermissionError(f"EXCLUDED_PATH_ACCESS_DENIED: {resolved_rel!r} matches exclude_paths")
    return resolved


def _walk_workspace_filtered(
    workspace_dir: Path,
    *,
    exclude_paths: Sequence[str] = DEFAULT_EXCLUDE_PATHS,
) -> Tuple[List[str], List[Tuple[str, Path]], List[Tuple[str, Path]]]:
    """Deterministic single-source filtered traversal shared by copy and hash operations.

    Prunes excluded directories BEFORE descending (so huge directories like node_modules/
    are never walked) and fails closed on symlinks escaping workspace_dir or pointing into
    excluded paths.

    Returns `(rel_dirs, regular_files, validated_internal_symlinks)`.
    """
    ws_real = workspace_dir.resolve()
    rel_dirs: List[str] = []
    regular_files: List[Tuple[str, Path]] = []
    internal_symlinks: List[Tuple[str, Path]] = []

    for cur_root_str, dirnames, filenames in os.walk(str(ws_real), topdown=True, followlinks=False):
        cur_root = Path(cur_root_str)
        rel_parent = "" if cur_root == ws_real else cur_root.relative_to(ws_real).as_posix()
        dirnames.sort()
        filenames.sort()

        kept_dirs: List[str] = []
        for d in dirnames:
            rel_d = f"{rel_parent}/{d}" if rel_parent else d
            if path_matches_exclude_patterns(rel_d, exclude_paths, is_dir=True):
                continue
            full_d = cur_root / d
            if full_d.is_symlink():
                _validate_symlink_inside_workspace(ws_real, full_d, rel_d, exclude_paths)
                internal_symlinks.append((rel_d, full_d))
                # Do not descend into directory symlinks (prevents cycles and duplicate traversal)
                continue
            rel_dirs.append(rel_d)
            kept_dirs.append(d)
        dirnames[:] = kept_dirs

        for fn in filenames:
            rel_f = f"{rel_parent}/{fn}" if rel_parent else fn
            if path_matches_exclude_patterns(rel_f, exclude_paths, is_dir=False):
                continue
            full_f = cur_root / fn
            if full_f.is_symlink():
                _validate_symlink_inside_workspace(ws_real, full_f, rel_f, exclude_paths)
                internal_symlinks.append((rel_f, full_f))
                continue
            if full_f.is_file():
                regular_files.append((rel_f, full_f))

    return rel_dirs, regular_files, internal_symlinks


def copy_workspace_filtered(
    workspace_dir: Path,
    dest_dir: Path,
    *,
    exclude_paths: Sequence[str] = DEFAULT_EXCLUDE_PATHS,
) -> None:
    """Copies workspace_dir into dest_dir applying identical exclusion and symlink safety rules as hashing."""
    rel_dirs, regular_files, internal_symlinks = _walk_workspace_filtered(
        workspace_dir, exclude_paths=exclude_paths
    )
    if dest_dir.exists():
        shutil.rmtree(dest_dir)
    dest_dir.mkdir(parents=True, exist_ok=True)
    for rel_d in rel_dirs:
        (dest_dir / rel_d).mkdir(parents=True, exist_ok=True)
    for rel_f, src_f in regular_files:
        dst_f = dest_dir / rel_f
        dst_f.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src_f, dst_f, follow_symlinks=False)
    for rel_l, src_l in internal_symlinks:
        dst_l = dest_dir / rel_l
        dst_l.parent.mkdir(parents=True, exist_ok=True)
        os.symlink(os.readlink(str(src_l)), str(dst_l))


def hash_workspace_tree_filtered(
    workspace_dir: Path,
    *,
    exclude_paths: Sequence[str] = DEFAULT_EXCLUDE_PATHS,
) -> Dict[str, str]:
    """Computes deterministic relative-path -> SHA-256 map using identical exclusion/symlink rules as copy."""
    _rel_dirs, regular_files, _internal_symlinks = _walk_workspace_filtered(
        workspace_dir, exclude_paths=exclude_paths
    )
    hashes: Dict[str, str] = {}
    for rel_f, src_f in sorted(regular_files, key=lambda pair: pair[0]):
        hashes[rel_f] = hashlib.sha256(src_f.read_bytes()).hexdigest()
    return hashes


def resolve_scoped_test_files_from_commands(
    workspace_dir: Path,
    contract: "ProjectVerificationContract",
    commands: Sequence[Sequence[str]],
) -> Tuple[Dict[str, Path], List[str]]:
    """Statically resolves explicit test file paths referenced by trusted scoped_test_commands.

    Never executes shell strings, never recursively scans `tests/`, and fails closed on
    unsafe commands, path traversal, symlink escapes, or excluded test paths.

    Returns `(resolved_rel_to_path, missing_or_unresolved_references)`.
    """
    ws_real = workspace_dir.resolve()
    resolved: Dict[str, Path] = {}
    missing_or_unresolved: List[str] = []

    def _try_register_file_rel(raw_rel: str) -> bool:
        p = resolve_contained_workspace_path(
            ws_real,
            raw_rel,
            exclude_paths=contract.exclude_paths,
            allow_missing=True,
        )
        if p.exists() and p.is_file():
            rel_norm = p.resolve().relative_to(ws_real).as_posix()
            resolved[rel_norm] = p.resolve()
            return True
        return False

    def _resolve_unittest_target(tok: str) -> None:
        if not tok or "\x00" in tok or tok.startswith("/") or ".." in Path(tok.replace("\\", "/")).parts:
            raise PermissionError(f"UNSAFE_SCOPED_TEST_PATH: {tok!r}")
        if "/" in tok or "\\" in tok or tok.endswith(".py"):
            if not _try_register_file_rel(tok):
                missing_or_unresolved.append(f"MISSING_TEST_FILE:{tok}")
            return
        # Dotted module / class / method target (e.g. tests.test_app.ModATests)
        parts = [seg for seg in tok.split(".") if seg]
        if not parts or any(seg in (".", "..") for seg in parts):
            raise PermissionError(f"UNSAFE_SCOPED_TEST_PATH: {tok!r}")
        for k in range(len(parts), 0, -1):
            candidate_rel = "/".join(parts[:k]) + ".py"
            if _try_register_file_rel(candidate_rel):
                return
        missing_or_unresolved.append(f"MISSING_TEST_MODULE:{tok}")

    def _resolve_pytest_target(tok: str) -> None:
        file_part = tok.split("::", 1)[0].strip()
        if not file_part or "\x00" in file_part or file_part.startswith("/") or ".." in Path(file_part.replace("\\", "/")).parts:
            raise PermissionError(f"UNSAFE_SCOPED_TEST_PATH: {tok!r}")
        candidate = resolve_contained_workspace_path(
            ws_real,
            file_part,
            exclude_paths=contract.exclude_paths,
            allow_missing=True,
        )
        if candidate.exists() and candidate.is_dir():
            # Never recursively expand directory targets like 'tests/'
            missing_or_unresolved.append(f"UNSCOPED_TEST_DIRECTORY_NOT_EXPANDED:{file_part}")
            return
        if candidate.exists() and candidate.is_file():
            rel_norm = candidate.resolve().relative_to(ws_real).as_posix()
            resolved[rel_norm] = candidate.resolve()
            return
        missing_or_unresolved.append(f"MISSING_TEST_FILE:{file_part}")

    pytest_value_flags = frozenset({"-k", "-m", "-o", "-c", "-n", "--maxfail", "--tb", "--rootdir", "--confcutdir", "--junitxml"})
    unittest_value_flags = frozenset({"-k", "-s", "-p", "-t"})

    for raw_cmd in commands:
        argv = [str(a) for a in raw_cmd]
        ok_cmd, cmd_reason = _validate_command_argv(argv)
        if not ok_cmd:
            raise PermissionError(f"UNSAFE_SCOPED_TEST_COMMAND: {cmd_reason}")
        exe = argv[0]
        if exe == "pytest":
            i = 1
            while i < len(argv):
                tok = argv[i]
                if tok in pytest_value_flags:
                    i += 2
                    continue
                if tok.startswith("-"):
                    i += 1
                    continue
                _resolve_pytest_target(tok)
                i += 1
            continue

        # exe == "python3"
        if "-m" in argv:
            m_idx = argv.index("-m")
            if m_idx + 1 >= len(argv):
                missing_or_unresolved.append(f"MALFORMED_TEST_COMMAND:{' '.join(argv)}")
                continue
            mod_name = argv[m_idx + 1]
            rest = argv[m_idx + 2 :]
            if mod_name == "unittest":
                if rest and rest[0] == "discover":
                    missing_or_unresolved.append(f"UNSCOPED_TEST_DISCOVERY_NOT_EXPANDED:{' '.join(argv)}")
                    continue
                i = 0
                while i < len(rest):
                    tok = rest[i]
                    if tok in unittest_value_flags:
                        i += 2
                        continue
                    if tok.startswith("-"):
                        i += 1
                        continue
                    _resolve_unittest_target(tok)
                    i += 1
            elif mod_name == "pytest":
                i = 0
                while i < len(rest):
                    tok = rest[i]
                    if tok in pytest_value_flags:
                        i += 2
                        continue
                    if tok.startswith("-"):
                        i += 1
                        continue
                    _resolve_pytest_target(tok)
                    i += 1
            else:
                missing_or_unresolved.append(f"UNSUPPORTED_TEST_RUNNER_MODULE:{mod_name}")
        else:
            # Direct script invocation: python3 [-B] tests/test_foo.py
            i = 1
            found_script = False
            while i < len(argv):
                tok = argv[i]
                if tok.startswith("-"):
                    i += 1
                    continue
                if tok.endswith(".py"):
                    _resolve_pytest_target(tok)
                    found_script = True
                break
            if not found_script:
                missing_or_unresolved.append(f"UNRESOLVED_TEST_COMMAND:{' '.join(argv)}")

    ordered = {k: resolved[k] for k in sorted(resolved.keys())}
    return ordered, missing_or_unresolved

DEFAULT_SECURITY_FORBIDDEN_PATTERNS: Tuple[Tuple[str, str], ...] = (
    (r"\beval\s*\(", "Forbidden dynamic eval() call"),
    (r"\bexec\s*\(", "Forbidden dynamic exec() call"),
    (r"\bos\.system\s*\(", "Forbidden os.system() shell execution"),
    (r"shell\s*=\s*True", "Forbidden subprocess shell=True"),
    (r"__import__\s*\(", "Forbidden dynamic __import__()"),
    (r"f[\"']\s*(SELECT|INSERT|UPDATE|DELETE)\b.*\{", "Potential SQL string interpolation"),
)

_FILE_BLOCK_RE = re.compile(
    r"^###\s+FILE:\s*(?P<path>[^\n\r]+?)\s*\r?\n```[a-zA-Z0-9_-]*\r?\n(?P<body>.*?)\r?\n```",
    re.MULTILINE | re.DOTALL,
)


EXECUTOR_PRIVACY_LEVELS = ("standard", "no_external_executors")


@dataclass(frozen=True)
class ProjectVerificationContract:
    """Declarative project-specific verification and authorization contract."""

    project_name: str
    allowed_write_paths: Tuple[str, ...]
    forbidden_paths: Tuple[str, ...]
    acceptance_criteria: Tuple[str, ...]
    test_commands: Tuple[Tuple[str, ...], ...]
    regression_commands: Tuple[Tuple[str, ...], ...] = ()
    scoped_test_commands: Dict[str, Tuple[Tuple[str, ...], ...]] = field(default_factory=dict)
    security_forbidden_patterns: Tuple[Tuple[str, str], ...] = DEFAULT_SECURITY_FORBIDDEN_PATTERNS
    human_authorization_triggers: Dict[str, str] = field(default_factory=dict)
    command_timeout_seconds: int = 60
    exclude_paths: Tuple[str, ...] = DEFAULT_EXCLUDE_PATHS
    read_only_context_paths: Tuple[str, ...] = ()
    verify_freeze_manifest_on_promote: bool = False
    is_read_only_default: bool = False
    permitted_capabilities: Tuple[str, ...] = ()
    # Owner's privacy limit for outside coding agents: "standard", or "no_external_executors" (no task content may be
    # sent to Codex, Claude Code or Antigravity). Part of the contract file, so the approval signs it.
    executor_privacy: str = "standard"

    def __post_init__(self) -> None:
        if self.executor_privacy not in EXECUTOR_PRIVACY_LEVELS:
            raise ValueError(f"INVALID_CONTRACT_CONFIG: executor_privacy must be one of {', '.join(EXECUTOR_PRIVACY_LEVELS)}.")
        if not set(self.permitted_capabilities) <= set(CAPABILITIES):
            raise ValueError(f"INVALID_CONTRACT_CONFIG: permitted_capabilities allows only {', '.join(CAPABILITIES)}.")
        if not isinstance(self.verify_freeze_manifest_on_promote, bool):
            raise ValueError(
                "INVALID_CONTRACT_CONFIG: verify_freeze_manifest_on_promote must be a boolean."
            )
        if not isinstance(self.is_read_only_default, bool):
            raise ValueError(
                "INVALID_CONTRACT_CONFIG: is_read_only_default must be a boolean."
            )
        norm_excludes: List[str] = []
        for raw in self.exclude_paths:
            pn, trailing = _normalize_contract_path(raw, field_name="exclude_paths", allow_glob=True)
            norm_excludes.append(pn + ("/" if trailing else ""))
        norm_allowed: List[str] = []
        for raw in self.allowed_write_paths:
            pn, trailing = _normalize_contract_path(raw, field_name="allowed_write_paths", allow_glob=False)
            norm_allowed.append(pn)
            if path_matches_exclude_patterns(pn, norm_excludes, is_dir=trailing):
                raise ValueError(
                    f"CONFLICTING_CONTRACT_CONFIG: allowed_write_paths entry {raw!r} conflicts with exclude_paths."
                )
        for raw in self.forbidden_paths:
            _normalize_contract_path(raw, field_name="forbidden_paths", allow_glob=False)
        for raw in self.read_only_context_paths:
            pn, trailing = _normalize_contract_path(raw, field_name="read_only_context_paths", allow_glob=False)
            if path_matches_exclude_patterns(pn, norm_excludes, is_dir=trailing):
                raise ValueError(
                    f"CONFLICTING_CONTRACT_CONFIG: read_only_context_paths entry {raw!r} conflicts with exclude_paths."
                )
            for aw in norm_allowed:
                if _paths_overlap(pn, aw):
                    raise ValueError(
                        f"CONFLICTING_CONTRACT_CONFIG: read_only_context_paths entry {raw!r} overlaps "
                        f"allowed_write_paths entry {aw!r}; read-only context must never overlap writable scope."
                    )

    @classmethod
    def read_only_inspection_default(cls, project_name: str) -> "ProjectVerificationContract":
        """Strict read-only fallback contract when a workspace has no `verification_contract.json`.

        Permits read-only inspection, planning, and analysis (`allowed_write_paths=()`),
        while mechanically blocking all file writes and external coding-agent edits.
        """
        return cls(
            project_name=str(project_name or "read_only_workspace"),
            allowed_write_paths=(),
            forbidden_paths=(),
            acceptance_criteria=(
                "Read-only workspace inspection, analysis, and planning only; "
                "file modifications and external coding agents require an explicit valid verification_contract.json.",
            ),
            test_commands=(),
            is_read_only_default=True,
        )

    @classmethod
    def from_json_file(cls, path: Path) -> "ProjectVerificationContract":
        doc = json.loads(path.read_text(encoding="utf-8"))
        sec_pats = tuple(
            (str(item["pattern"]), str(item["reason"]))
            for item in (doc.get("security_forbidden_patterns") or [])
        ) or DEFAULT_SECURITY_FORBIDDEN_PATTERNS
        scoped_raw = doc.get("scoped_test_commands") or {}
        scoped_map = {
            str(k): tuple(tuple(str(a) for a in cmd) for cmd in cmds)
            for k, cmds in scoped_raw.items()
        }
        raw_excludes = doc.get("exclude_paths")
        if raw_excludes is None:
            merged_excludes = DEFAULT_EXCLUDE_PATHS
        else:
            if not isinstance(raw_excludes, list):
                raise ValueError("INVALID_CONTRACT_CONFIG: exclude_paths must be a JSON list when present.")
            seen_ex: List[str] = list(DEFAULT_EXCLUDE_PATHS)
            for item in raw_excludes:
                if not isinstance(item, str):
                    raise ValueError(
                        f"INVALID_CONTRACT_CONFIG: exclude_paths entry must be string, got {type(item).__name__}"
                    )
                if item not in seen_ex:
                    seen_ex.append(item)
            merged_excludes = tuple(seen_ex)

        raw_ro_ctx = doc.get("read_only_context_paths")
        if raw_ro_ctx is None:
            ro_ctx: Tuple[str, ...] = ()
        else:
            if not isinstance(raw_ro_ctx, list):
                raise ValueError("INVALID_CONTRACT_CONFIG: read_only_context_paths must be a JSON list when present.")
            ro_ctx = tuple(raw_ro_ctx)

        raw_verify_freeze = doc.get("verify_freeze_manifest_on_promote", False)
        if not isinstance(raw_verify_freeze, bool):
            raise ValueError(
                "INVALID_CONTRACT_CONFIG: verify_freeze_manifest_on_promote must be a boolean."
            )

        raw_caps = doc.get("permitted_capabilities", [])
        if not isinstance(raw_caps, list) or not all(isinstance(c, str) for c in raw_caps):
            raise ValueError("INVALID_CONTRACT_CONFIG: permitted_capabilities must be a JSON list of names when present.")

        return cls(
            project_name=str(doc["project_name"]),
            allowed_write_paths=tuple(str(p) for p in doc["allowed_write_paths"]),
            forbidden_paths=tuple(str(p) for p in doc.get("forbidden_paths") or ()),
            acceptance_criteria=tuple(str(c) for c in doc.get("acceptance_criteria") or ()),
            test_commands=tuple(tuple(str(a) for a in cmd) for cmd in doc["test_commands"]),
            regression_commands=tuple(tuple(str(a) for a in cmd) for cmd in doc.get("regression_commands") or ()),
            scoped_test_commands=scoped_map,
            security_forbidden_patterns=sec_pats,
            human_authorization_triggers={
                str(k): str(v) for k, v in (doc.get("human_authorization_triggers") or {}).items()
            },
            command_timeout_seconds=int(doc.get("command_timeout_seconds", 60)),
            exclude_paths=merged_excludes,
            read_only_context_paths=ro_ctx,
            verify_freeze_manifest_on_promote=raw_verify_freeze,
            permitted_capabilities=tuple(raw_caps),
            executor_privacy=str(doc.get("executor_privacy", "standard")),
        )

    def is_path_excluded(self, rel_path: str, *, is_dir: bool = False) -> bool:
        return path_matches_exclude_patterns(rel_path, self.exclude_paths, is_dir=is_dir)

    def is_read_only_context_path(self, rel_path: str) -> bool:
        p = rel_path.strip().replace("\\", "/")
        while p.startswith("./"):
            p = p[2:]
        p = p.rstrip("/")
        if not p:
            return False
        for ro in self.read_only_context_paths:
            rn = ro.strip().replace("\\", "/")
            while rn.startswith("./"):
                rn = rn[2:]
            rn = rn.rstrip("/")
            if p == rn or p.startswith(rn + "/"):
                return True
        return False

    def resolve_test_commands_for_scope(self, task_scope_paths: Optional[Sequence[str]]) -> Tuple[Tuple[str, ...], ...]:
        if not task_scope_paths or not self.scoped_test_commands:
            return self.test_commands
        matched: List[Tuple[str, ...]] = []
        seen = set()
        for raw in task_scope_paths:
            p = raw.strip().replace("\\", "/")
            for key, cmds in self.scoped_test_commands.items():
                kn = key.rstrip("/")
                if p == kn or p.startswith(kn + "/"):
                    for c in cmds:
                        if c not in seen:
                            seen.add(c)
                            matched.append(c)
        return tuple(matched) if matched else self.test_commands

    def path_is_permitted(self, rel_path: str, task_scope_paths: Optional[Sequence[str]] = None) -> Tuple[bool, str]:
        p = rel_path.strip().replace("\\", "/")
        if not p or p.startswith("/") or ".." in Path(p).parts or "\x00" in p:
            return False, f"Unsafe or absolute path rejected: {rel_path!r}"
        if self.is_path_excluded(p):
            return False, f"Path {p!r} matches exclude_paths rule and cannot be modified"
        if self.is_read_only_context_path(p):
            return False, f"Path {p!r} is restricted to read_only_context_paths and cannot be modified"
        for forb in self.forbidden_paths:
            fn = forb.rstrip("/")
            if p == fn or p.startswith(fn + "/"):
                return False, f"Path {p!r} violates forbidden_paths rule ({forb!r})"
        in_allowed = any(
            p == a.rstrip("/") or p.startswith(a.rstrip("/") + "/")
            for a in self.allowed_write_paths
        )
        if not in_allowed:
            return False, f"Path {p!r} is outside allowed_write_paths ({list(self.allowed_write_paths)})"
        if task_scope_paths is not None:
            in_task = any(
                p == s.rstrip("/") or p.startswith(s.rstrip("/") + "/")
                for s in task_scope_paths
            )
            if not in_task:
                return False, f"Path {p!r} exceeds assigned task scope ({list(task_scope_paths)})"
        return True, "ok"

    def required_human_gate_for_paths(self, paths: Sequence[str]) -> Optional[str]:
        for raw in paths:
            p = raw.strip().replace("\\", "/")
            for trigger_prefix, gate_type in self.human_authorization_triggers.items():
                tp = trigger_prefix.rstrip("/")
                if p == tp or p.startswith(tp + "/"):
                    return gate_type
        return None


@dataclass(frozen=True)
class ProjectVerificationResult:
    passed: bool
    apply_status: str
    extracted_files: Dict[str, str]
    test_passed_count: int
    test_total_count: int
    regression_count: int
    security_checks_passed: bool
    blockers: Tuple[str, ...]
    sanitized_feedback: str
    details: Dict[str, Any]


def _import_sandbox():
    """The bubblewrap sandbox for candidate code. `integration/candidate_sandbox.py` is a byte-identical copy of the frozen
    oracle's `advanced_benchmark/harness_v2/sandbox.py` (a test keeps them equal), so the product does not depend on the
    private benchmark archive being installed. On a system without a sandbox for model-written code (today: anything
    but Linux) it is refused, so nothing runs unisolated."""
    from backend.platform_support import PlatformFeatureUnavailable
    from backend.platform_support.sandbox import candidate_sandbox_module

    try:
        return candidate_sandbox_module()
    except PlatformFeatureUnavailable as exc:
        raise IsolationUnavailable(str(exc)) from exc


def _visible_repo_root(sandbox: Any, iso_repo: Path) -> str:
    """Where generated code sees the project copy: /work/repo inside bubblewrap, the real folder in the Windows and
    macOS sandboxes (they have no separate file-system view)."""
    from backend.platform_support.sandbox import is_native_sandbox

    return sandbox.visible_path(str(iso_repo), "/work/repo") if is_native_sandbox(sandbox) else "/work/repo"


def _sandbox_name(sandbox: Any) -> str:
    from backend.platform_support.sandbox import is_native_sandbox

    return sandbox.NAME if is_native_sandbox(sandbox) else "bubblewrap"


def _sanitize_output(text: str) -> str:
    s = re.sub(r"/home/[^\s\"']+", "<host_path>", text or "")
    s = re.sub(r"/tmp/[^\s\"']+", "<sandbox_tmp>", s)
    return s.strip()


def extract_untrusted_file_blocks(
    model_output: str,
    contract: ProjectVerificationContract,
    *,
    task_scope_paths: Optional[Sequence[str]] = None,
) -> Tuple[Dict[str, str], List[str]]:
    """Extracts ### FILE: blocks from untrusted model output and checks scope/security."""
    extracted: Dict[str, str] = {}
    errors: List[str] = []

    for m in _FILE_BLOCK_RE.finditer(model_output or ""):
        rel = m.group("path").strip()
        body = m.group("body")
        ok, reason = contract.path_is_permitted(rel, task_scope_paths=task_scope_paths)
        if not ok:
            errors.append(f"SCOPE_VIOLATION:{reason}")
            continue
        if "..." in body and ("# ..." in body or "... existing code" in body.lower()):
            errors.append(f"PLACEHOLDER_REJECTED:ellipsis placeholder in {rel}")
            continue
        extracted[rel] = body + ("\n" if not body.endswith("\n") else "")

    if not extracted and not errors:
        errors.append("NO_VALID_FILE_BLOCKS_FOUND")
    return extracted, errors


def _validate_command_argv(argv: Sequence[str]) -> Tuple[bool, str]:
    if not argv:
        return False, "Empty verification command"
    exe = argv[0]
    allowed_exes = {"python3", "pytest"}
    if exe not in allowed_exes:
        return False, f"Disallowed verification executable {exe!r}; permitted: {sorted(allowed_exes)}"
    if any(tok in ("-c", "&&", ";", "|", "`") for tok in argv):
        return False, f"Disallowed inline/shell token in verification command: {list(argv)}"
    return True, "ok"


def _parse_unittest_counts(stderr_or_stdout: str, returncode: Optional[int]) -> Tuple[int, int]:
    """Parses Python unittest `Ran N test(s)` + failures/errors counts safely."""
    m_ran = re.search(r"Ran\s+(\d+)\s+tests?\s+in", stderr_or_stdout)
    total = int(m_ran.group(1)) if m_ran else (1 if returncode == 0 else 1)
    failed = 0
    m_fail = re.search(r"failures=(\d+)", stderr_or_stdout)
    m_err = re.search(r"errors=(\d+)", stderr_or_stdout)
    if m_fail:
        failed += int(m_fail.group(1))
    if m_err:
        failed += int(m_err.group(1))
    if failed == 0 and returncode != 0:
        failed = max(1, total)
    passed = max(0, total - failed)
    return passed, total


def compute_text_sha256(text: str) -> str:
    return hashlib.sha256((text or "").encode("utf-8")).hexdigest()


def compute_extracted_file_hashes(extracted_files: Dict[str, str]) -> Dict[str, str]:
    return {rel: compute_text_sha256(content) for rel, content in sorted(extracted_files.items())}


def _read_exact_text(path: Path) -> str:
    """A file's text exactly as stored: no line-ending translation, so hashes, backups and restores are byte-exact."""
    with open(path, "r", encoding="utf-8", newline="") as fh:
        return fh.read()


def _write_exact_text(path: Path, content: str) -> None:
    """Writes `content` exactly: Windows' text mode would otherwise turn every \n into \r\n."""
    with open(path, "w", encoding="utf-8", newline="") as fh:
        fh.write(content)


def _atomic_write_text(dest: Path, content: str) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = dest.parent / f".tmp_promote_{dest.name}_{uuid.uuid4().hex[:8]}"
    try:
        with open(tmp_path, "w", encoding="utf-8", newline="") as fh:
            fh.write(content)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp_path, dest)
        _fsync_directory_best_effort(dest.parent)
    except Exception:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass
        raise


def rollback_promoted_files(
    workspace_dir: Path,
    file_manifest: Dict[str, Dict[str, Any]],
) -> List[str]:
    """Restores workspace files from a durable promotion journal backup manifest.

    For files that existed prior to promotion, atomically restores the exact backed-up
    content from `backup_path` (verifying `backup_sha256`). For newly created files
    (`existed_before == False`), removes the file if present.
    """
    restored: List[str] = []
    for rel, entry in sorted(file_manifest.items()):
        dest = workspace_dir / rel
        if entry.get("existed_before"):
            bpath = Path(entry["backup_path"])
            if not bpath.exists():
                raise RuntimeError(
                    f"PROMOTION_ROLLBACK_FAILED: durable backup missing for {rel!r} at {bpath}"
                )
            content = _read_exact_text(bpath)
            exp_sha = entry.get("backup_sha256")
            if exp_sha and compute_text_sha256(content) != exp_sha:
                raise RuntimeError(
                    f"PROMOTION_ROLLBACK_FAILED: backup SHA-256 mismatch for {rel!r}"
                )
            _atomic_write_text(dest, content)
            restored.append(rel)
        else:
            if dest.exists():
                dest.unlink()
                _fsync_directory_best_effort(dest.parent)
            restored.append(rel)
    return restored


def verify_workspace_matches_manifest(
    workspace_dir: Path,
    file_manifest: Dict[str, Dict[str, Any]],
) -> Tuple[bool, List[str]]:
    """Checks whether every promoted file on disk matches its expected post-promotion SHA-256."""
    mismatches: List[str] = []
    for rel, entry in sorted(file_manifest.items()):
        dest = workspace_dir / rel
        if not dest.exists():
            mismatches.append(f"MISSING:{rel}")
            continue
        got_sha = compute_text_sha256(_read_exact_text(dest))
        exp_sha = entry.get("new_sha256")
        if got_sha != exp_sha:
            mismatches.append(f"HASH_MISMATCH:{rel}:expected={exp_sha}:got={got_sha}")
    return len(mismatches) == 0, mismatches


def _fsync_directory_best_effort(directory: Path) -> None:
    try:
        fd = os.open(str(directory), os.O_RDONLY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
    except OSError:
        pass


class IsolatedProjectVerifier:
    """Validates candidate file proposals against a project's verification contract inside bubblewrap."""

    def require_isolation(self) -> None:
        """Raises IsolationUnavailable unless the sandbox is shown to isolate right now."""
        with tempfile.TemporaryDirectory(prefix="proj_probe_") as tmp:
            problems = isolation_problems(_import_sandbox(), Path(tmp))
        if problems:
            raise IsolationUnavailable("; ".join(problems))

    def verify_proposal(
        self,
        *,
        workspace_dir: Path,
        contract: ProjectVerificationContract,
        model_output: str,
        task_scope_paths: Optional[Sequence[str]] = None,
        task_test_commands: Optional[Sequence[Tuple[str, ...]]] = None,
        expected_artifact_sha256: Optional[str] = None,
    ) -> ProjectVerificationResult:
        computed_sha = compute_text_sha256(model_output or "")
        if expected_artifact_sha256 is not None and computed_sha != expected_artifact_sha256:
            mismatch_msg = (
                f"ARTIFACT_HASH_MISMATCH: expected={expected_artifact_sha256}, computed={computed_sha}"
            )
            return ProjectVerificationResult(
                passed=False,
                apply_status="ARTIFACT_HASH_MISMATCH",
                extracted_files={},
                test_passed_count=0,
                test_total_count=0,
                regression_count=0,
                security_checks_passed=False,
                blockers=(mismatch_msg,),
                sanitized_feedback=mismatch_msg,
                details={
                    "expected_artifact_sha256": expected_artifact_sha256,
                    "computed_artifact_sha256": computed_sha,
                },
            )
        extracted, extract_errors = extract_untrusted_file_blocks(
            model_output, contract, task_scope_paths=task_scope_paths
        )
        if extract_errors:
            fb = _sanitize_output(
                "Patch extraction / scope validation failed: " + "; ".join(extract_errors)
            )
            return ProjectVerificationResult(
                passed=False,
                apply_status="FAILED_TO_APPLY",
                extracted_files={},
                test_passed_count=0,
                test_total_count=0,
                regression_count=0,
                security_checks_passed=False,
                blockers=tuple(extract_errors),
                sanitized_feedback=fb,
                details={"extract_errors": extract_errors},
            )

        # Static security scan on proposed untrusted code BEFORE executing inside sandbox
        sec_violations: List[str] = []
        for rel, content in extracted.items():
            for pat, reason in contract.security_forbidden_patterns:
                if re.search(pat, content, re.IGNORECASE):
                    sec_violations.append(f"SECURITY_VIOLATION:{rel}:{reason}")
            if is_python_file(rel, content):
                sec_violations += [
                    f"SECURITY_VIOLATION:{rel}:{reason}"
                    for reason in scan_generated_python(content, permitted=contract.permitted_capabilities)
                ]
        if sec_violations:
            fb = _sanitize_output(
                "Static security scan blocked proposed changes: " + "; ".join(sec_violations)
            )
            return ProjectVerificationResult(
                passed=False,
                apply_status="REJECTED_SECURITY_SCAN",
                extracted_files={},
                test_passed_count=0,
                test_total_count=0,
                regression_count=0,
                security_checks_passed=False,
                blockers=tuple(sec_violations),
                sanitized_feedback=fb,
                details={"security_violations": sec_violations},
            )

        sandbox = _import_sandbox()
        cmds_primary = (
            tuple(task_test_commands)
            if task_test_commands
            else contract.resolve_test_commands_for_scope(task_scope_paths)
        )
        cmds_regression = tuple(contract.regression_commands)
        all_cmds: List[Tuple[str, Tuple[str, ...]]] = (
            [("test", c) for c in cmds_primary] + [("regression", c) for c in cmds_regression]
        )

        # Validate all commands strictly before spawning any sandbox
        for _kind, argv in all_cmds:
            ok_cmd, cmd_reason = _validate_command_argv(argv)
            if not ok_cmd:
                return ProjectVerificationResult(
                    passed=False,
                    apply_status="INVALID_CONTRACT_COMMAND",
                    extracted_files={},
                    test_passed_count=0,
                    test_total_count=0,
                    regression_count=0,
                    security_checks_passed=False,
                    blockers=(f"UNAUTHORIZED_COMMAND:{cmd_reason}",),
                    sanitized_feedback=cmd_reason,
                    details={"command": list(argv)},
                )

        if all_cmds:
            self.require_isolation()

        # Copy workspace to an isolated disposable directory; NEVER mutate real workspace on failure
        with tempfile.TemporaryDirectory(prefix="proj_verify_") as tmp:
            iso_repo = Path(tmp) / "repo"
            copy_workspace_filtered(
                workspace_dir,
                iso_repo,
                exclude_paths=contract.exclude_paths,
            )
            for rel, content in extracted.items():
                dest = iso_repo / rel
                dest.parent.mkdir(parents=True, exist_ok=True)
                _write_exact_text(dest, content)

            total_passed = 0
            total_tests = 0
            regression_failures = 0
            blockers: List[str] = []
            cmd_logs: List[Dict[str, Any]] = []
            feedback_lines: List[str] = []

            guard_dir = Path(tmp) / "guard"
            marker = prepare_guard(guard_dir, generated_files=sorted(extracted), permitted=contract.permitted_capabilities,
                                   root=_visible_repo_root(sandbox, iso_repo))
            policy_violations: List[str] = []
            binds = [(str(iso_repo), "/work/repo", False), (str(guard_dir), "/work/guard", False)]
            for kind, argv in all_cmds:
                proc = sandbox.run(
                    binds=binds,
                    argv=list(argv),
                    timeout=contract.command_timeout_seconds,
                    chdir="/work/repo",
                    env={"PYTHONPATH": "/work/guard:/work/repo"},
                )
                combined = (proc.get("stdout") or "") + "\n" + (proc.get("stderr") or "")
                blocked_calls, finished, combined = read_guard_report(combined, marker)
                passed_n, total_n = _parse_unittest_counts(combined, proc.get("returncode"))
                total_passed += passed_n
                total_tests += total_n
                cmd_ok = (not proc.get("timed_out")) and (proc.get("returncode") == 0)
                if cmd_ok and not finished:
                    blocked_calls = [*blocked_calls, "process:ended_early_or_guard_not_loaded"]
                if blocked_calls:
                    cmd_ok = False
                    new = [f"SANDBOX_POLICY_VIOLATION:{c}" for c in blocked_calls if f"SANDBOX_POLICY_VIOLATION:{c}" not in policy_violations]
                    policy_violations += new
                    blockers += new
                    feedback_lines.append(
                        f"[{kind.upper()} BLOCKED] The generated code tried something this project does not permit: {', '.join(blocked_calls)}"
                    )
                elif not cmd_ok:
                    if kind == "regression":
                        regression_failures += max(1, total_n - passed_n)
                        blockers.append(f"REGRESSION_TEST_FAILED:{' '.join(argv)}")
                    elif proc.get("timed_out"):
                        blockers.append(f"VERIFICATION_TIMEOUT:{' '.join(argv)}")
                    else:
                        blockers.append(f"TEST_FAILED:{' '.join(argv)}")
                    # Extract actionable failure summary lines
                    tail_lines = [
                        ln for ln in combined.splitlines()
                        if any(k in ln for k in ("FAIL:", "ERROR:", "AssertionError", "ValueError", "TypeError", "SyntaxError", "FAILED ("))
                    ]
                    excerpt = "\n".join(tail_lines[-12:]) if tail_lines else combined[-800:]
                    feedback_lines.append(f"[{kind.upper()} FAILURE] {_sanitize_output(excerpt)}")
                cmd_logs.append({
                    "kind": kind,
                    "argv": list(argv),
                    "returncode": proc.get("returncode"),
                    "timed_out": proc.get("timed_out"),
                    "passed": passed_n,
                    "total": total_n,
                    "ok": cmd_ok,
                })

            overall_pass = (len(blockers) == 0) and (total_tests > 0) and (total_passed == total_tests)
            sanitized_fb = (
                f"All {total_passed}/{total_tests} isolated {_sandbox_name(sandbox)} checks passed with 0 regressions."
                if overall_pass
                else "\n".join(feedback_lines)
            )
            return ProjectVerificationResult(
                passed=overall_pass,
                apply_status="APPLIED",
                extracted_files=extracted,
                test_passed_count=total_passed,
                test_total_count=total_tests,
                regression_count=regression_failures,
                security_checks_passed=not policy_violations,
                blockers=tuple(blockers),
                sanitized_feedback=sanitized_fb,
                details={
                    "sandbox": "bubblewrap_no_network_no_host_secrets",
                    "isolation_checked_before_run": bool(all_cmds),
                    "permitted_capabilities": list(contract.permitted_capabilities),
                    "commands": cmd_logs,
                    "modified_files": sorted(extracted.keys()),
                },
            )

    @staticmethod
    def build_promotion_manifest_and_backups(
        workspace_dir: Path,
        contract: ProjectVerificationContract,
        extracted_files: Dict[str, str],
        backup_dir: Path,
        *,
        task_scope_paths: Optional[Sequence[str]] = None,
        expected_file_hashes: Optional[Dict[str, str]] = None,
    ) -> Dict[str, Dict[str, Any]]:
        """Validates all target files and writes durable fsynced backups before any replacement."""
        backup_dir.mkdir(parents=True, exist_ok=True)
        manifest: Dict[str, Dict[str, Any]] = {}
        for idx, (rel, content) in enumerate(sorted(extracted_files.items())):
            ok, reason = contract.path_is_permitted(rel, task_scope_paths=task_scope_paths)
            if not ok:
                raise RuntimeError(f"Refused promoting unauthorized file: {reason}")
            new_sha = compute_text_sha256(content)
            if expected_file_hashes is not None:
                exp = expected_file_hashes.get(rel)
                if exp != new_sha:
                    raise RuntimeError(
                        f"ARTIFACT_HASH_MISMATCH during promotion of {rel!r}: expected={exp}, got={new_sha}"
                    )
            dest = workspace_dir / rel
            existed = dest.exists()
            backup_path_str: Optional[str] = None
            backup_sha: Optional[str] = None
            if existed:
                orig_content = _read_exact_text(dest)
                backup_sha = compute_text_sha256(orig_content)
                bpath = backup_dir / f"bak_{idx:03d}_{dest.name}.bak"
                _atomic_write_text(bpath, orig_content)
                backup_path_str = str(bpath)
            manifest[rel] = {
                "new_sha256": new_sha,
                "existed_before": existed,
                "backup_path": backup_path_str,
                "backup_sha256": backup_sha,
            }
        _fsync_directory_best_effort(backup_dir)
        return manifest

    @staticmethod
    def promote_verified_files(
        workspace_dir: Path,
        contract: ProjectVerificationContract,
        extracted_files: Dict[str, str],
        *,
        task_scope_paths: Optional[Sequence[str]] = None,
        expected_file_hashes: Optional[Dict[str, str]] = None,
        backup_manifest: Optional[Dict[str, Dict[str, Any]]] = None,
        after_each_replace_hook: Optional[Any] = None,
    ) -> List[str]:
        """Crash-safe multi-file transactional promotion of ALREADY-VERIFIED files.

        1. Pre-validates all paths and optional SHA-256 content hashes before touching disk.
        2. Stages every new file to a sibling temp file with flush + fsync.
        3. Replaces files via os.replace(); if any failure occurs mid-batch (e.g. after file 1
           is replaced), rolls back all replaced files using `backup_manifest` (or in-memory
           pre-images if no external backup manifest was supplied) so no partial multi-file
           state is left behind on recoverable exceptions.
        4. For hard process death mid-batch, the caller persists `backup_manifest` in a
           SQLite `promotion_journals` row (`APPLYING`) so restart recovery rolls back or
           completes deterministically.
        """
        # Phase 1: Validate every file path and hash before touching the workspace
        validated: List[Tuple[str, Path, str]] = []
        in_memory_preimages: Dict[str, Tuple[bool, Optional[str]]] = {}
        for rel, content in sorted(extracted_files.items()):
            ok, reason = contract.path_is_permitted(rel, task_scope_paths=task_scope_paths)
            if not ok:
                raise RuntimeError(f"Refused promoting unauthorized file: {reason}")
            if expected_file_hashes is not None:
                exp = expected_file_hashes.get(rel)
                got = compute_text_sha256(content)
                if exp != got:
                    raise RuntimeError(
                        f"ARTIFACT_HASH_MISMATCH during promotion of {rel!r}: expected={exp}, got={got}"
                    )
            dest = workspace_dir / rel
            if backup_manifest is None:
                if dest.exists():
                    in_memory_preimages[rel] = (True, _read_exact_text(dest))
                else:
                    in_memory_preimages[rel] = (False, None)
            validated.append((rel, dest, content))

        # Phase 2: Stage temp files with fsync before ANY os.replace()
        staged_pairs: List[Tuple[str, Path, Path]] = []
        replaced_rels: List[str] = []
        try:
            for rel, dest, content in validated:
                dest.parent.mkdir(parents=True, exist_ok=True)
                tmp_path = dest.parent / f".tmp_promote_{dest.name}_{uuid.uuid4().hex[:8]}"
                with open(tmp_path, "w", encoding="utf-8", newline="") as fh:  # byte-exact: no \r\n on Windows
                    fh.write(content)
                    fh.flush()
                    os.fsync(fh.fileno())
                staged_pairs.append((rel, tmp_path, dest))

            touched_dirs = set()
            for idx, (rel, tmp_path, dest) in enumerate(staged_pairs):
                os.replace(tmp_path, dest)
                replaced_rels.append(rel)
                touched_dirs.add(dest.parent)
                if after_each_replace_hook is not None:
                    after_each_replace_hook(idx, rel, dest)
            for d in touched_dirs:
                _fsync_directory_best_effort(d)
            return sorted(replaced_rels)
        except Exception:
            # Clean up any un-replaced temp files
            for _rel, tmp_path, _dest in staged_pairs:
                if tmp_path.exists():
                    try:
                        tmp_path.unlink()
                    except OSError:
                        pass
            # Roll back any files already replaced in this multi-file batch!
            if replaced_rels:
                if backup_manifest is not None:
                    subset = {r: backup_manifest[r] for r in replaced_rels if r in backup_manifest}
                    rollback_promoted_files(workspace_dir, subset)
                else:
                    for rel in replaced_rels:
                        existed, orig_text = in_memory_preimages[rel]
                        dest = workspace_dir / rel
                        if existed and orig_text is not None:
                            _atomic_write_text(dest, orig_text)
                        elif not existed and dest.exists():
                            dest.unlink()
            raise

