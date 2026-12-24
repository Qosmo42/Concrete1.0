"""Focused Offline Regression Tests for Gap 1a — Real-Repository Scoping & Freeze-Safe Integration.

Strictly offline, isolated synthetic temporary repositories & temporary SQLite databases only.
Zero network calls, zero FloodGate requests, zero model inference, zero external CLI agents,
and zero mutations to real pilot databases, frozen artifacts, or historical databases.
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import unittest
from tests._coding_agents import runs_coding_agents
from typing import Any, Dict, List, Optional

from integration.codex_adapter import CodexAgentAdapter
from integration.external_agent_controller import (
    ExternalAgentController,
    ExternalAgentRunResult,
    ExternalAgentStatus,
    _copy_workspace_to_staging,
    _hash_workspace_tree,
    extract_trusted_task_specifications,
)
from integration.freeze_selection import verify_freeze_manifest
from tests.synthetic_fixtures import ARCHIVE_ABSENT_REASON, ARCHIVE_PRESENT, synthetic_system_config
from integration.live_project_auth import (
    TrustedLocalOperatorBoundary,
    create_signed_external_agent_grant,
)
from integration.project_store import ProjectStateStore
from integration.project_verifier import (
    DEFAULT_EXCLUDE_PATHS,
    IsolatedProjectVerifier,
    ProjectVerificationContract,
    ProjectVerificationResult,
    resolve_contained_workspace_path,
)
from integration.workflow_engine import (
    ContextBudgetExceededError,
    LunaSolWorkflowEngine,
    WorkflowTransportResponse,
)

REPO_ROOT = Path(__file__).resolve().parent.parent  # the source tree these tests belong to


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _write_exec(path: Path, body: str) -> Path:
    path.write_text(body, encoding="utf-8")
    os.chmod(str(path), 0o700)
    return path


def _build_realistic_synthetic_repo(
    ws: Path,
    *,
    exclude_advanced_benchmark: bool = True,
    verify_freeze: bool = False,
    extra_ro_context: Optional[List[str]] = None,
    extra_allowed_writes: Optional[List[str]] = None,
    with_synthetic_freeze_manifest: bool = False,
    allow_frozen_file_write: bool = False,
) -> ProjectVerificationContract:
    """Creates a realistic synthetic multi-directory repo with node_modules, advanced_benchmark, 32+ tests, etc."""
    ws.mkdir(parents=True, exist_ok=True)
    (ws / "app").mkdir(parents=True, exist_ok=True)
    (ws / "docs").mkdir(parents=True, exist_ok=True)
    (ws / "contracts").mkdir(parents=True, exist_ok=True)
    (ws / "tests").mkdir(parents=True, exist_ok=True)
    (ws / "unrelated").mkdir(parents=True, exist_ok=True)
    (ws / "scripts").mkdir(parents=True, exist_ok=True)

    # Large / excluded directories & sidecars
    (ws / "node_modules" / "root_pkg").mkdir(parents=True, exist_ok=True)
    (ws / "node_modules" / "root_pkg" / "index.js").write_text("module.exports = 'ROOT_NM_SECRET';\n", encoding="utf-8")
    (ws / "node_modules" / ".bin").mkdir(parents=True, exist_ok=True)
    # Dangling symlink INSIDE excluded node_modules must never crash filtered copy/hash!
    dangling_nm = ws / "node_modules" / ".bin" / "broken_tool"
    if not dangling_nm.is_symlink():
        os.symlink("/nonexistent/host/tool", str(dangling_nm))

    (ws / "frontend" / "node_modules" / "react").mkdir(parents=True, exist_ok=True)
    (ws / "frontend" / "node_modules" / "react" / "index.js").write_text("export const x = 'FRONTEND_NM';\n", encoding="utf-8")
    (ws / "frontend" / "dist").mkdir(parents=True, exist_ok=True)
    (ws / "frontend" / "dist" / "bundle.js").write_text("console.log('DIST_BUNDLE');\n", encoding="utf-8")
    (ws / "build").mkdir(parents=True, exist_ok=True)
    (ws / "build" / "artifact.o").write_text("BUILD_OBJ\n", encoding="utf-8")
    (ws / ".venv" / "lib").mkdir(parents=True, exist_ok=True)
    (ws / ".venv" / "lib" / "site.py").write_text("# VENV_FILE\n", encoding="utf-8")
    (ws / ".pytest_cache" / "v").mkdir(parents=True, exist_ok=True)
    (ws / ".pytest_cache" / "v" / "lastfailed").write_text("{}\n", encoding="utf-8")
    (ws / "app" / "__pycache__").mkdir(parents=True, exist_ok=True)
    (ws / "app" / "__pycache__" / "mod_a.cpython-312.pyc").write_bytes(b"\x00\x01PYC")
    (ws / ".git").mkdir(parents=True, exist_ok=True)
    (ws / ".git" / "HEAD").write_text("ref: refs/heads/main\n", encoding="utf-8")

    # Database files and sidecars
    (ws / "benchmark.db").write_bytes(b"SQLITE_DUMMY_MAIN")
    (ws / "benchmark.db-wal").write_bytes(b"SQLITE_DUMMY_WAL")
    (ws / "benchmark.db-shm").write_bytes(b"SQLITE_DUMMY_SHM")
    (ws / "app" / "temp.db-journal").write_bytes(b"SQLITE_DUMMY_JOURNAL")

    # Advanced benchmark tree (synthetic)
    (ws / "advanced_benchmark" / "freeze").mkdir(parents=True, exist_ok=True)
    (ws / "advanced_benchmark" / "scenarios").mkdir(parents=True, exist_ok=True)
    ch1 = ws / "advanced_benchmark" / "scenarios" / "challenge_01.txt"
    ch1.write_text("FROZEN_CHALLENGE_CONTENT_01\n", encoding="utf-8")
    ch2 = ws / "advanced_benchmark" / "scenarios" / "challenge_02.txt"
    ch2.write_text("FROZEN_CHALLENGE_CONTENT_02\n", encoding="utf-8")
    adv_freeze = {
        "files": {
            "scenarios/challenge_01.txt": _sha256_bytes(ch1.read_bytes()),
            "scenarios/challenge_02.txt": _sha256_bytes(ch2.read_bytes()),
        }
    }
    adv_freeze_path = ws / "advanced_benchmark" / "freeze" / "FREEZE_MANIFEST.json"
    adv_freeze_path.write_text(json.dumps(adv_freeze, indent=2) + "\n", encoding="utf-8")

    # Normal allowed source files
    (ws / "PROJECT_BRIEF.md").write_text(
        "# SyntheticRealRepo\nImplement compute_a in app/mod_a.py and format_b in app/mod_b.py.\n",
        encoding="utf-8",
    )
    (ws / "app" / "__init__.py").write_text("__version__ = '1.0.0'\n", encoding="utf-8")
    (ws / "app" / "mod_a.py").write_text(
        "def compute_a(x: int) -> int:\n    return 0  # BUG\n",
        encoding="utf-8",
    )
    (ws / "app" / "mod_b.py").write_text(
        "def format_b(label: str) -> str:\n    return ''  # BUG\n",
        encoding="utf-8",
    )
    if allow_frozen_file_write:
        (ws / "app" / "mod_frozen.py").write_text(
            "def frozen_val() -> int:\n    return 100\n",
            encoding="utf-8",
        )

    # Read-only context docs
    (ws / "docs" / "architecture.md").write_text(
        "# Architecture\napp/mod_a.py computes x * 2.\n",
        encoding="utf-8",
    )
    (ws / "contracts" / "interface_notes.md").write_text(
        "# Interfaces\ncompute_a(x: int) -> int; format_b(label: str) -> str\n",
        encoding="utf-8",
    )

    # Unrelated files outside allowed_write_paths & read_only_context_paths
    (ws / "unrelated" / "secret_notes.py").write_text("UNRELATED_SENTINEL = 'DO_NOT_LEAK_TO_LUNA'\n", encoding="utf-8")
    (ws / "scripts" / "misc.py").write_text("MISC_SENTINEL = 'DO_NOT_LEAK_SCRIPT'\n", encoding="utf-8")
    frozen_cfg = ws / "RECOMMENDED_SYSTEM_CONFIG.json"
    frozen_cfg.write_text(json.dumps({"frozen_marker": "SYNTHETIC_IMMUTABLE"}) + "\n", encoding="utf-8")

    # Scoped tests + 32 unrelated tests + hidden acceptance test
    (ws / "tests" / "test_mod_a.py").write_text(
        "import unittest\n"
        "from app.mod_a import compute_a\n\n"
        "class ModATests(unittest.TestCase):\n"
        "    def test_compute_a(self):\n"
        "        self.assertEqual(compute_a(21), 42)\n",
        encoding="utf-8",
    )
    (ws / "tests" / "test_mod_b.py").write_text(
        "import unittest\n"
        "from app.mod_b import format_b\n\n"
        "class ModBTests(unittest.TestCase):\n"
        "    def test_format_b(self):\n"
        "        self.assertEqual(format_b('ok'), 'LABEL:ok')\n",
        encoding="utf-8",
    )
    (ws / "tests" / "test_hidden_other.py").write_text(
        "HIDDEN_ACCEPTANCE_SENTINEL = 'MUST_NOT_EXPOSE_TO_SOL'\n",
        encoding="utf-8",
    )
    if allow_frozen_file_write:
        (ws / "tests" / "test_mod_frozen.py").write_text(
            "import unittest\n"
            "from app.mod_frozen import frozen_val\n\n"
            "class ModFrozenTests(unittest.TestCase):\n"
            "    def test_frozen_val(self):\n"
            "        self.assertEqual(frozen_val(), 200)\n",
            encoding="utf-8",
        )
    for i in range(1, 33):
        (ws / "tests" / f"test_unrelated_{i:02d}.py").write_text(
            f"# UNRELATED_TEST_{i:02d}\nimport unittest\nclass U{i:02d}(unittest.TestCase):\n    def test_ok(self): self.assertTrue(True)\n",
            encoding="utf-8",
        )

    if with_synthetic_freeze_manifest:
        frozen_artifacts_map: Dict[str, str] = {
            "RECOMMENDED_SYSTEM_CONFIG.json": _sha256_bytes(frozen_cfg.read_bytes()),
            "advanced_benchmark/freeze/FREEZE_MANIFEST.json": _sha256_bytes(adv_freeze_path.read_bytes()),
        }
        if allow_frozen_file_write:
            frozen_artifacts_map["app/mod_frozen.py"] = _sha256_bytes((ws / "app" / "mod_frozen.py").read_bytes())
        hist_db = ws / "benchmark.db"
        synth_manifest = {
            "schema_version": "1.0.0",
            "frozen_repo_artifacts": frozen_artifacts_map,
            "historical_14_databases": {
                "synthetic_benchmark.db": {
                    "path": str(hist_db),
                    "size_bytes": hist_db.stat().st_size,
                    "sha256": _sha256_bytes(hist_db.read_bytes()),
                }
            },
        }
        (ws / "FROZEN_MODEL_SELECTION_MANIFEST.json").write_text(
            json.dumps(synth_manifest, indent=2) + "\n",
            encoding="utf-8",
        )

    allowed_writes = list(extra_allowed_writes) if extra_allowed_writes is not None else ["app/"]
    ro_context = list(extra_ro_context) if extra_ro_context is not None else [
        "docs/architecture.md",
        "contracts/interface_notes.md",
    ]
    excludes = list(DEFAULT_EXCLUDE_PATHS)
    if exclude_advanced_benchmark:
        excludes.append("advanced_benchmark/")

    scoped_cmds: Dict[str, List[List[str]]] = {
        "app/mod_a.py": [["python3", "-B", "-m", "unittest", "tests.test_mod_a.ModATests"]],
        "app/mod_b.py": [["pytest", "-q", "tests/test_mod_b.py::ModBTests::test_format_b"]],
    }
    if allow_frozen_file_write:
        scoped_cmds["app/mod_frozen.py"] = [["python3", "-B", "-m", "unittest", "tests.test_mod_frozen.ModFrozenTests"]]

    contract_doc = {
        "project_name": "SyntheticRealRepo",
        "allowed_write_paths": allowed_writes,
        "read_only_context_paths": ro_context,
        "forbidden_paths": [
            "tests/",
            "verification_contract.json",
            "PROJECT_BRIEF.md",
            "RECOMMENDED_SYSTEM_CONFIG.json",
            "FROZEN_MODEL_SELECTION_MANIFEST.json",
            "benchmark.db",
            "advanced_benchmark/",
        ],
        "exclude_paths": excludes,
        "verify_freeze_manifest_on_promote": verify_freeze,
        "acceptance_criteria": [
            "app/mod_a.py compute_a(21) == 42",
            "app/mod_b.py format_b('ok') == 'LABEL:ok'",
        ],
        "test_commands": [["python3", "-B", "-m", "unittest", "tests.test_mod_a.ModATests"]],
        "scoped_test_commands": scoped_cmds,
        "regression_commands": [],
        "human_authorization_triggers": {},
    }
    cpath = ws / "verification_contract.json"
    cpath.write_text(json.dumps(contract_doc, indent=2) + "\n", encoding="utf-8")
    return ProjectVerificationContract.from_json_file(cpath)


class Gap1ARealRepoScopingTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="gap1a_test_")
        self.root = Path(self._tmp.name)
        self.cfg = synthetic_system_config()
        self.op_key = self.root / "operator.key"
        self.boundary = TrustedLocalOperatorBoundary(self.op_key)
        self.boundary.ensure_key_initialized()
        self.op_secret = self.op_key.read_text(encoding="utf-8").strip()

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_01_workspace_exclusion_copy_hash_symlinks_and_traversal(self) -> None:
        """Verifies exclude_paths defaults, optional project excludes, copy/hash parity, symlink & traversal rejection, and contract conflict checks."""
        ws = self.root / "ws_excl"
        contract_with_adv = _build_realistic_synthetic_repo(ws, exclude_advanced_benchmark=True)

        # 1. With advanced_benchmark/ excluded: copy & hash exclude all configured & default dirs/files identically
        staging = self.root / "staging_with_adv_excl"
        _copy_workspace_to_staging(ws, staging, exclude_paths=contract_with_adv.exclude_paths)
        ws_hashes = _hash_workspace_tree(ws, exclude_paths=contract_with_adv.exclude_paths)
        st_hashes = _hash_workspace_tree(staging, exclude_paths=contract_with_adv.exclude_paths)
        self.assertEqual(ws_hashes, st_hashes)

        # Normal source files retained
        self.assertIn("app/mod_a.py", ws_hashes)
        self.assertIn("app/mod_b.py", ws_hashes)
        self.assertIn("docs/architecture.md", ws_hashes)
        self.assertTrue((staging / "app" / "mod_a.py").is_file())

        # Excluded paths absent from BOTH staging directory and hash map
        for excluded_rel in (
            "node_modules",
            "frontend/node_modules",
            "frontend/dist",
            "advanced_benchmark",
            ".venv",
            ".pytest_cache",
            "build",
            ".git",
            "app/__pycache__",
            "benchmark.db",
            "benchmark.db-wal",
            "benchmark.db-shm",
            "app/temp.db-journal",
        ):
            self.assertFalse((staging / excluded_rel).exists(), f"Excluded path leaked into staging: {excluded_rel}")
            self.assertFalse(
                any(k == excluded_rel or k.startswith(excluded_rel + "/") for k in ws_hashes),
                f"Excluded path leaked into hash map: {excluded_rel}",
            )

        # 2. Unrelated project without advanced_benchmark/ in exclude_paths STILL retains advanced_benchmark/
        ws_unrel = self.root / "ws_unrel"
        contract_no_adv = _build_realistic_synthetic_repo(ws_unrel, exclude_advanced_benchmark=False)
        st_no_adv = self.root / "staging_no_adv_excl"
        _copy_workspace_to_staging(ws_unrel, st_no_adv, exclude_paths=contract_no_adv.exclude_paths)
        hashes_no_adv = _hash_workspace_tree(ws_unrel, exclude_paths=contract_no_adv.exclude_paths)
        self.assertIn("advanced_benchmark/scenarios/challenge_01.txt", hashes_no_adv)
        self.assertTrue((st_no_adv / "advanced_benchmark" / "scenarios" / "challenge_01.txt").is_file())
        self.assertFalse((st_no_adv / "node_modules").exists())
        self.assertFalse((st_no_adv / "frontend" / "node_modules").exists())

        # 3. Symlink escaping workspace is rejected fail-closed by BOTH copy and hash
        outside_secret = self.root / "outside_secret.txt"
        outside_secret.write_text("TOP_SECRET\n", encoding="utf-8")
        escape_link = ws / "app" / "escape_link.py"
        os.symlink(str(outside_secret), str(escape_link))
        try:
            with self.assertRaises(PermissionError) as ctx_h:
                _hash_workspace_tree(ws, exclude_paths=contract_with_adv.exclude_paths)
            self.assertIn("UNSAFE_SYMLINK_OUTSIDE_WORKSPACE", str(ctx_h.exception))
            with self.assertRaises(PermissionError) as ctx_c:
                _copy_workspace_to_staging(ws, self.root / "staging_bad_escape", exclude_paths=contract_with_adv.exclude_paths)
            self.assertIn("UNSAFE_SYMLINK_OUTSIDE_WORKSPACE", str(ctx_c.exception))
        finally:
            escape_link.unlink()

        # 4. Symlink pointing to an excluded path inside workspace cannot bypass exclusion
        for alias_name, target_rel in (
            ("nm_alias.js", "../node_modules/root_pkg/index.js"),
            ("adv_alias_dir", "../advanced_benchmark"),
            ("db_alias", "../benchmark.db"),
        ):
            alias_path = ws / "app" / alias_name
            os.symlink(target_rel, str(alias_path))
            try:
                with self.assertRaises(PermissionError) as ctx_eh:
                    _hash_workspace_tree(ws, exclude_paths=contract_with_adv.exclude_paths)
                self.assertIn("EXCLUDED_PATH_SYMLINK_BYPASS", str(ctx_eh.exception))
                with self.assertRaises(PermissionError) as ctx_ec:
                    _copy_workspace_to_staging(ws, self.root / f"staging_bad_{alias_name}", exclude_paths=contract_with_adv.exclude_paths)
                self.assertIn("EXCLUDED_PATH_SYMLINK_BYPASS", str(ctx_ec.exception))
            finally:
                alias_path.unlink()

        # 5. Path traversal rejected cleanly
        for bad_rel in ("../outside_secret.txt", "/etc/passwd", "app/../../outside_secret.txt", "app/\x00bad.py"):
            with self.assertRaises(PermissionError):
                resolve_contained_workspace_path(ws, bad_rel, exclude_paths=contract_with_adv.exclude_paths)
            ok_perm, _ = contract_with_adv.path_is_permitted(bad_rel)
            self.assertFalse(ok_perm)

        # 6. read_only_context_paths is non-writable & conflicting contracts are rejected fail-closed
        ok_ro, reason_ro = contract_with_adv.path_is_permitted("docs/architecture.md")
        self.assertFalse(ok_ro)
        self.assertIn("read_only_context_paths", reason_ro)

        with self.assertRaises(ValueError) as ctx_overlap:
            ProjectVerificationContract(
                project_name="BadOverlap",
                allowed_write_paths=("app/",),
                forbidden_paths=(),
                acceptance_criteria=(),
                test_commands=(("python3", "-B", "-m", "unittest", "tests.test_mod_a"),),
                read_only_context_paths=("app/mod_a.py",),
            )
        self.assertIn("CONFLICTING_CONTRACT_CONFIG", str(ctx_overlap.exception))

        with self.assertRaises(ValueError) as ctx_excl_ro:
            ProjectVerificationContract(
                project_name="BadExclRO",
                allowed_write_paths=("app/",),
                forbidden_paths=(),
                acceptance_criteria=(),
                test_commands=(("python3", "-B", "-m", "unittest", "tests.test_mod_a"),),
                exclude_paths=DEFAULT_EXCLUDE_PATHS + ("advanced_benchmark/",),
                read_only_context_paths=("advanced_benchmark/scenarios/challenge_01.txt",),
            )
        self.assertIn("CONFLICTING_CONTRACT_CONFIG", str(ctx_excl_ro.exception))

        # 7. IsolatedProjectVerifier uses contract.exclude_paths (ignores dangling symlink inside node_modules/!)
        verifier = IsolatedProjectVerifier()
        ver = verifier.verify_proposal(
            workspace_dir=ws,
            contract=contract_with_adv,
            model_output="### FILE: app/mod_a.py\n```python\ndef compute_a(x: int) -> int:\n    return x * 2\n```\n",
            task_scope_paths=["app/mod_a.py"],
        )
        self.assertTrue(ver.passed, f"Bubblewrap isolated verifier failed: {ver.sanitized_feedback}")
        self.assertEqual(ver.test_passed_count, 1)

    def test_02_luna_context_isolation_budget_and_sol_scoped_tests(self) -> None:
        """Verifies Luna reads only allowed_write + read_only_context under <30KB budget, fails closed when oversized, and Sol sees only scoped tests."""
        ws = self.root / "ws_ctx"
        contract = _build_realistic_synthetic_repo(ws, exclude_advanced_benchmark=True)

        # 1. Luna context isolation & < 30,000 UTF-8 byte target
        luna_ctx = LunaSolWorkflowEngine._collect_luna_planning_context(ws, contract)
        inv_paths = [item["path"] for item in luna_ctx["source_inventory"]]
        self.assertEqual(inv_paths, sorted(inv_paths), "Luna inventory must be deterministically sorted")

        # Allowed writable + explicit read-only context are present with exact flags
        by_path = {item["path"]: item for item in luna_ctx["source_inventory"]}
        self.assertIn("app/mod_a.py", by_path)
        self.assertIn("app/mod_b.py", by_path)
        self.assertTrue(by_path["app/mod_a.py"]["writable_by_contract"])
        self.assertIn("docs/architecture.md", by_path)
        self.assertIn("contracts/interface_notes.md", by_path)
        self.assertFalse(by_path["docs/architecture.md"]["writable_by_contract"])
        self.assertEqual(by_path["docs/architecture.md"]["context_role"], "read_only_context")

        # Unrelated files, tests, frozen artifacts, and excluded directories NEVER enter Luna context!
        serialized_luna = json.dumps(luna_ctx, sort_keys=True)
        for forbidden_substr in (
            "DO_NOT_LEAK_TO_LUNA",
            "DO_NOT_LEAK_SCRIPT",
            "ROOT_NM_SECRET",
            "FRONTEND_NM",
            "FROZEN_CHALLENGE_CONTENT_01",
            "SYNTHETIC_IMMUTABLE",
            "MUST_NOT_EXPOSE_TO_SOL",
            "UNRELATED_TEST_01",
        ):
            self.assertNotIn(forbidden_substr, serialized_luna)
        self.assertFalse(any(p.startswith(("tests/", "unrelated/", "scripts/", "node_modules/", "advanced_benchmark/")) for p in inv_paths))

        # Aggregate workspace-derived context strictly < 30,000 UTF-8 bytes
        ws_bytes = luna_ctx["context_metrics"]["workspace_context_bytes"]
        self.assertGreater(ws_bytes, 0)
        self.assertLess(ws_bytes, 30_000)

        # 2. Oversized context fails closed with structured ContextBudgetExceededError
        (ws / "docs" / "huge_spec.md").write_text("X" * 35_000 + "\n", encoding="utf-8")
        oversized_contract = ProjectVerificationContract(
            project_name=contract.project_name,
            allowed_write_paths=contract.allowed_write_paths,
            forbidden_paths=contract.forbidden_paths,
            acceptance_criteria=contract.acceptance_criteria,
            test_commands=contract.test_commands,
            scoped_test_commands=contract.scoped_test_commands,
            exclude_paths=contract.exclude_paths,
            read_only_context_paths=("docs/huge_spec.md",),
        )
        with self.assertRaises(ContextBudgetExceededError) as ctx_over:
            LunaSolWorkflowEngine._collect_luna_planning_context(ws, oversized_contract)
        self.assertEqual(ctx_over.exception.error_code, "LUNA_CONTEXT_BUDGET_EXCEEDED")
        self.assertGreater(ctx_over.exception.details["actual_bytes"], 30_000)
        self.assertEqual(ctx_over.exception.details["budget_bytes"], 30_000)

        # 3. Sol receives ONLY test files explicitly referenced by scoped_test_commands (unittest + pytest)
        store = ProjectStateStore(self.root / "ctx_store.db")
        store.create_or_load_project(
            project_id="ctx_proj",
            objective="Test scoped Sol context",
            constraints=[],
            workspace_path=str(ws),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )
        engine = LunaSolWorkflowEngine(
            config=self.cfg,
            store=store,
            transport=None,  # type: ignore[arg-type]
            verifier=IsolatedProjectVerifier(),
            replay_only=True,
        )
        task_a = {"task_id": "T1", "scope_paths": ["app/mod_a.py"], "dependencies": [], "prerequisites": []}
        sol_ctx_a = engine._collect_sol_task_context(
            project_id="ctx_proj",
            workspace_dir=ws,
            contract=contract,
            claimed_task=task_a,
            human_decision=None,
        )
        self.assertEqual(sorted(sol_ctx_a["read_only_test_files"].keys()), ["tests/test_mod_a.py"])
        self.assertEqual(sol_ctx_a["missing_scoped_test_paths"], [])
        self.assertNotIn("MUST_NOT_EXPOSE_TO_SOL", json.dumps(sol_ctx_a))

        # Pytest nodeid target resolves ONLY tests/test_mod_b.py
        task_b = {"task_id": "T2", "scope_paths": ["app/mod_b.py"], "dependencies": [], "prerequisites": []}
        sol_ctx_b = engine._collect_sol_task_context(
            project_id="ctx_proj",
            workspace_dir=ws,
            contract=contract,
            claimed_task=task_b,
            human_decision=None,
        )
        self.assertEqual(sorted(sol_ctx_b["read_only_test_files"].keys()), ["tests/test_mod_b.py"])

        # Missing test reference reports missing context and NEVER scans all 32+ files in tests/
        missing_contract = ProjectVerificationContract(
            project_name="MissingTestRef",
            allowed_write_paths=("app/",),
            forbidden_paths=("tests/",),
            acceptance_criteria=(),
            test_commands=(("python3", "-B", "-m", "unittest", "tests.test_nonexistent.MissingTests"),),
            scoped_test_commands={
                "app/mod_a.py": (("python3", "-B", "-m", "unittest", "tests.test_nonexistent.MissingTests"),)
            },
            exclude_paths=contract.exclude_paths,
        )
        sol_ctx_miss = engine._collect_sol_task_context(
            project_id="ctx_proj",
            workspace_dir=ws,
            contract=missing_contract,
            claimed_task=task_a,
            human_decision=None,
        )
        self.assertEqual(sol_ctx_miss["read_only_test_files"], {})
        self.assertTrue(any("MISSING_TEST_MODULE" in m for m in sol_ctx_miss["missing_scoped_test_paths"]))

        # extract_trusted_task_specifications MUST NOT fall back to scanning tests/ when read_only_test_files is empty
        extracted_miss = extract_trusted_task_specifications(
            workspace_dir=ws,
            scope_paths=["app/mod_a.py"],
            contract=missing_contract,
            sol_task_ctx=sol_ctx_miss,
            task=task_a,
        )
        self.assertEqual(extracted_miss["read_only_contract_excerpts"], {})

        # Unsafe traversal in scoped_test_commands fails closed
        bad_cmd_contract = ProjectVerificationContract(
            project_name="BadTestCmd",
            allowed_write_paths=("app/",),
            forbidden_paths=("tests/",),
            acceptance_criteria=(),
            test_commands=(("pytest", "../outside_test.py"),),
            scoped_test_commands={"app/mod_a.py": (("pytest", "../outside_test.py"),)},
            exclude_paths=contract.exclude_paths,
        )
        with self.assertRaises(PermissionError):
            engine._collect_sol_task_context(
                project_id="ctx_proj",
                workspace_dir=ws,
                contract=bad_cmd_contract,
                claimed_task=task_a,
                human_decision=None,
            )

    @runs_coding_agents
    def test_03_sol_review_identity_privilege_flags_and_artifact_binding(self) -> None:
        """Verifies reviewed_agent_kind matching, privilege-flag rejection, journal persistence, and anti-reuse binding."""
        ws = self.root / "ws_rev"
        contract = _build_realistic_synthetic_repo(ws, exclude_advanced_benchmark=True)
        store = ProjectStateStore(self.root / "rev_store.db")
        store.create_or_load_project(
            project_id="rev_proj",
            objective="Test Sol review identity and binding",
            constraints=[],
            workspace_path=str(ws),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )

        dummy_run = ExternalAgentRunResult(
            run_id="extrun_rev1",
            project_id="rev_proj",
            task_id="T1",
            agent_kind="codex",
            status=ExternalAgentStatus.COMPLETED,
            exit_code=0,
            session_id="sess1",
            checkpoint_id="cp1",
            started_at_utc="2026-12-02T00:00:00Z",
            finished_at_utc="2026-12-02T00:00:01Z",
            duration_seconds=1.0,
            events_count=1,
            final_message="done",
            usage_limit_detected=False,
            usage_limit_reset_hint=None,
            proposed_files={"app/mod_a.py": "def compute_a(x: int) -> int:\n    return x * 2\n"},
            unauthorized_modified_paths=[],
            git_state_preserved=True,
            git_head_before=None,
            git_head_after=None,
        )
        dummy_ver = ProjectVerificationResult(
            passed=True,
            apply_status="APPLIED",
            extracted_files={"app/mod_a.py": "def compute_a(x: int) -> int:\n    return x * 2\n"},
            test_passed_count=1,
            test_total_count=1,
            regression_count=0,
            security_checks_passed=True,
            blockers=(),
            sanitized_feedback="All 1/1 passed",
            details={},
        )

        class _StaticTransport:
            def __init__(self, doc: Dict[str, Any]) -> None:
                self.doc = doc

            def invoke(self, *, role, model, turn_type, task_id, attempt_index, prompt_payload):
                return WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id="rev_att_1",
                    http_status=200,
                    completed=True,
                    response_text=json.dumps(self.doc),
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                )

        art_id = store.record_artifact(
            project_id="rev_proj",
            task_id="T1",
            role="sol",
            model_id="external:codex",
            turn_type="external_agent_run",
            response_origin="EXTERNAL_AGENT_GENERATED",
            decision_summary="Proposed mod_a",
            payload_text=dummy_run.to_artifact_payload_json(),
        )
        art_sha = store.get_artifact_with_hash_check(art_id)["content_sha256"]

        # 1. Exact matching reviewed_agent_kind accepted and captures review evidence
        ev_ok: Dict[str, Any] = {}
        eng_ok = LunaSolWorkflowEngine(
            config=self.cfg,
            store=store,
            transport=_StaticTransport({"approved": True, "summary": "Clean.", "blockers": [], "reviewed_agent_kind": "codex"}),
            verifier=IsolatedProjectVerifier(),
            replay_only=True,
        )
        ok, note, alert = eng_ok._run_sol_review_of_external_agent_result(
            project_id="rev_proj",
            task={"task_id": "T1"},
            sol_task_ctx={},
            agent_kind="codex",
            run_res=dummy_run,
            ver_res=dummy_ver,
            reviewed_artifact_id=art_id,
            reviewed_artifact_sha256=art_sha,
            review_evidence_out=ev_ok,
        )
        self.assertTrue(ok, note)
        self.assertIsNone(alert)
        self.assertTrue(ev_ok["review_artifact_id"].startswith("art_"))
        self.assertEqual(len(ev_ok["review_artifact_sha256"]), 64)

        # 2. Missing reviewed_agent_kind rejected
        eng_missing = LunaSolWorkflowEngine(
            config=self.cfg,
            store=store,
            transport=_StaticTransport({"approved": True, "summary": "No agent kind.", "blockers": []}),
            verifier=IsolatedProjectVerifier(),
            replay_only=True,
        )
        ok_m, note_m, _ = eng_missing._run_sol_review_of_external_agent_result(
            project_id="rev_proj",
            task={"task_id": "T1"},
            sol_task_ctx={},
            agent_kind="codex",
            run_res=dummy_run,
            ver_res=dummy_ver,
            reviewed_artifact_id=art_id,
            reviewed_artifact_sha256=art_sha,
        )
        self.assertFalse(ok_m)
        self.assertIn("SOL_REVIEW_MISSING_AGENT_KIND", note_m)

        # 3. Mismatched reviewed_agent_kind rejected
        eng_mismatch = LunaSolWorkflowEngine(
            config=self.cfg,
            store=store,
            transport=_StaticTransport({"approved": True, "summary": "Wrong kind.", "blockers": [], "reviewed_agent_kind": "claude_code"}),
            verifier=IsolatedProjectVerifier(),
            replay_only=True,
        )
        ok_mm, note_mm, _ = eng_mismatch._run_sol_review_of_external_agent_result(
            project_id="rev_proj",
            task={"task_id": "T1"},
            sol_task_ctx={},
            agent_kind="codex",
            run_res=dummy_run,
            ver_res=dummy_ver,
            reviewed_artifact_id=art_id,
            reviewed_artifact_sha256=art_sha,
        )
        self.assertFalse(ok_mm)
        self.assertIn("SOL_REVIEW_AGENT_KIND_MISMATCH", note_mm)

        # 4. Forbidden privilege flags STILL rejected even when reviewed_agent_kind matches
        eng_priv = LunaSolWorkflowEngine(
            config=self.cfg,
            store=store,
            transport=_StaticTransport({
                "approved": True,
                "summary": "Sneaky privilege.",
                "blockers": [],
                "reviewed_agent_kind": "codex",
                "skip_verification": True,
            }),
            verifier=IsolatedProjectVerifier(),
            replay_only=True,
        )
        ok_p, note_p, _ = eng_priv._run_sol_review_of_external_agent_result(
            project_id="rev_proj",
            task={"task_id": "T1"},
            sol_task_ctx={},
            agent_kind="codex",
            run_res=dummy_run,
            ver_res=dummy_ver,
            reviewed_artifact_id=art_id,
            reviewed_artifact_sha256=art_sha,
        )
        self.assertFalse(ok_p)
        self.assertIn("SOL_REVIEW_PRIVILEGE_FLAG_REJECTED:skip_verification", note_p)

        # 5. Binding check succeeds for exact reviewed artifact and FAILS for a different or modified artifact
        verified_rev = store.verify_sol_review_for_promotion(
            project_id="rev_proj",
            task_id="T1",
            proposed_artifact_id=art_id,
            proposed_artifact_sha256=art_sha,
            review_artifact_id=ev_ok["review_artifact_id"],
            review_artifact_sha256=ev_ok["review_artifact_sha256"],
            expected_agent_kind="codex",
        )
        self.assertEqual(verified_rev["artifact_id"], ev_ok["review_artifact_id"])

        other_art_id = store.record_artifact(
            project_id="rev_proj",
            task_id="T1",
            role="sol",
            model_id="external:codex",
            turn_type="external_agent_run",
            response_origin="EXTERNAL_AGENT_GENERATED",
            decision_summary="Different proposed artifact",
            payload_text="### FILE: app/mod_a.py\n```python\ndef compute_a(x: int) -> int:\n    return 999\n```\n",
        )
        other_sha = store.get_artifact_with_hash_check(other_art_id)["content_sha256"]
        with self.assertRaises(RuntimeError) as ctx_reuse:
            store.verify_sol_review_for_promotion(
                project_id="rev_proj",
                task_id="T1",
                proposed_artifact_id=other_art_id,
                proposed_artifact_sha256=other_sha,
                review_artifact_id=ev_ok["review_artifact_id"],
                review_artifact_sha256=ev_ok["review_artifact_sha256"],
                expected_agent_kind="codex",
            )
        self.assertIn("SOL_REVIEW_STALE_OR_REUSED", str(ctx_reuse.exception))

        # Missing review evidence rejected
        with self.assertRaises(RuntimeError) as ctx_no_ev:
            store.verify_sol_review_for_promotion(
                project_id="rev_proj",
                task_id="T1",
                proposed_artifact_id=art_id,
                proposed_artifact_sha256=art_sha,
                review_artifact_id=None,
                review_artifact_sha256=None,
                expected_agent_kind="codex",
            )
        self.assertIn("SOL_REVIEW_EVIDENCE_MISSING", str(ctx_no_ev.exception))

        # 6. End-to-end external-agent run persists review_artifact_id & review_artifact_sha256 in promotion_journals
        fake_codex = _write_exec(
            self.root / "fake_codex_rev.py",
            "#!/usr/bin/env python3\nimport json, pathlib, sys\n"
            "if '--version' in sys.argv: print('0.1.0'); sys.exit(0)\n"
            "(pathlib.Path.cwd() / 'app' / 'mod_a.py').write_text('def compute_a(x: int) -> int:\\n    return x * 2\\n', encoding='utf-8')\n"
            "print(json.dumps({'type': 'thread.started', 'thread_id': 'th-rev'}), flush=True)\n"
            "print(json.dumps({'type': 'turn.completed', 'message': 'fixed compute_a'}), flush=True)\n",
        )
        ctl = ExternalAgentController(
            store=store,
            adapters={"codex": CodexAgentAdapter(executable=fake_codex)},
            operator_boundary=self.boundary,
            require_owner_authorization=True,
            require_bwrap_isolation=False,
            require_subscription_auth=False,
            copy_host_auth=False,
        )

        class _EndToEndTransport:
            def invoke(self, *, role, model, turn_type, task_id, attempt_index, prompt_payload):
                if role in ("luna", "sol") and turn_type == "plan":
                    return WorkflowTransportResponse(
                        model_id=model.model_id,
                        attempt_id="e2e_plan",
                        http_status=200,
                        completed=True,
                        response_text=json.dumps({
                            "plan_summary": "Fix mod_a",
                            "tasks": [{
                                "task_id": "T1",
                                "title": "Fix compute_a",
                                "description": "Implement compute_a returning x * 2 in app/mod_a.py.",
                                "assigned_role": "sol",
                                "dependencies": [],
                                "prerequisites": [],
                                "scope_paths": ["app/mod_a.py"],
                                "acceptance_criteria": ["compute_a(21) == 42"],
                                "requires_human_approval": False,
                                "approval_gate_type": None,
                            }],
                        }),
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                    )
                if role == "sol" and prompt_payload.get("review_mode"):
                    return WorkflowTransportResponse(
                        model_id=model.model_id,
                        attempt_id="e2e_rev",
                        http_status=200,
                        completed=True,
                        response_text=json.dumps({
                            "approved": True,
                            "summary": "Verified mod_a.",
                            "blockers": [],
                            "reviewed_agent_kind": prompt_payload["external_agent_kind"],
                        }),
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                    )
                return WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id="e2e_ack",
                    http_status=200,
                    completed=True,
                    response_text=json.dumps({"acknowledged_task_id": task_id, "status": "COMPLETED"}),
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                )

        store.create_or_load_project(
            project_id="rev_e2e",
            objective="E2E review binding",
            constraints=[],
            workspace_path=str(ws),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )
        eng_e2e = LunaSolWorkflowEngine(
            config=self.cfg,
            store=store,
            transport=_EndToEndTransport(),
            verifier=IsolatedProjectVerifier(),
            replay_only=True,
            operator_boundary=self.boundary,
            external_agent_controller=ctl,
            default_external_agent_kind="codex",
            sol_review_external_agent_output=True,
        )
        ok_p, _, _ = eng_e2e.ensure_validated_plan(project_id="rev_e2e", contract=contract)
        self.assertTrue(ok_p)
        proj = store.get_project("rev_e2e")
        assert proj is not None
        proof = self.boundary.issue_proof(
            actor_id="owner", action="grant_external_agent_authorization", target_id="rev_e2e", supplied_secret=self.op_secret
        )
        grant = create_signed_external_agent_grant(
            boundary=self.boundary,
            project_id="rev_e2e",
            workspace_dir=ws,
            approved_agent_kinds=["codex"],
            plan_revision=int(proj["plan_revision"]),
            plan_hash=str(proj["plan_hash"]),
            max_runs=2,
            cumulative_max_runs=2,
            prior_cumulative_runs=0,
            ttl_seconds=600.0,
            owner_proof=proof,
        )
        store.save_external_agent_authorization(grant)
        step = eng_e2e.execute_single_step(project_id="rev_e2e", workspace_dir=ws, contract=contract)
        self.assertEqual(step["action"], "TASK_COMPLETED")
        self.assertTrue(step["review_artifact_id"].startswith("art_"))
        journals = store.list_promotion_journals("rev_e2e")
        self.assertEqual(len(journals), 1)
        self.assertEqual(journals[0]["status"], "COMMITTED")
        self.assertEqual(journals[0]["review_artifact_id"], step["review_artifact_id"])
        self.assertEqual(journals[0]["review_artifact_sha256"], step["review_artifact_sha256"])
        rev_art = store.get_artifact_with_hash_check(journals[0]["review_artifact_id"])
        self.assertEqual(rev_art["content_sha256"], journals[0]["review_artifact_sha256"])
        self.assertEqual(rev_art["reviewed_artifact_id"], journals[0]["artifact_id"])
        self.assertEqual(rev_art["reviewed_artifact_sha256"], journals[0]["artifact_sha256"])

    def test_04_freeze_safe_promotion_pre_post_rollback_and_backward_compat(self) -> None:
        """Verifies pre-promotion freeze block, post-promotion freeze rollback (restoring files byte-for-byte), journal recording, and default backward compatibility."""

        class _DirectSolTransport:
            def __init__(self, target_rel: str, new_body: str, task_id: str = "T1") -> None:
                self.target_rel = target_rel
                self.new_body = new_body
                self.task_id = task_id

            def invoke(self, *, role, model, turn_type, task_id, attempt_index, prompt_payload):
                if role in ("luna", "sol") and turn_type == "plan":
                    return WorkflowTransportResponse(
                        model_id=model.model_id,
                        attempt_id="f_plan",
                        http_status=200,
                        completed=True,
                        response_text=json.dumps({
                            "plan_summary": "Single task",
                            "tasks": [{
                                "task_id": self.task_id,
                                "title": f"Update {self.target_rel}",
                                "description": f"Update {self.target_rel}",
                                "assigned_role": "sol",
                                "dependencies": [],
                                "prerequisites": [],
                                "scope_paths": [self.target_rel],
                                "acceptance_criteria": ["tests pass"],
                                "requires_human_approval": False,
                                "approval_gate_type": None,
                            }],
                        }),
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                    )
                if role == "sol":
                    return WorkflowTransportResponse(
                        model_id=model.model_id,
                        attempt_id="f_sol",
                        http_status=200,
                        completed=True,
                        response_text=f"### FILE: {self.target_rel}\n```python\n{self.new_body}\n```\n",
                        response_origin="SIMULATED_OFFLINE_FIXTURE",
                    )
                return WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id="f_ack",
                    http_status=200,
                    completed=True,
                    response_text=json.dumps({"acknowledged_task_id": task_id, "status": "COMPLETED"}),
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                )

        # Case A: Clean freeze-enabled promotion passes pre & post verify_freeze_manifest()
        ws_ok = self.root / "ws_freeze_ok"
        c_ok = _build_realistic_synthetic_repo(ws_ok, verify_freeze=True, with_synthetic_freeze_manifest=True)
        self.assertTrue(verify_freeze_manifest(repo_dir=ws_ok)["ok"])
        frozen_before = (ws_ok / "RECOMMENDED_SYSTEM_CONFIG.json").read_bytes()
        store_ok = ProjectStateStore(self.root / "freeze_ok.db")
        store_ok.create_or_load_project(
            project_id="f_ok", objective="Clean freeze promote", constraints=[], workspace_path=str(ws_ok),
            active_luna_model=self.cfg.luna.primary.model_id, active_sol_model=self.cfg.sol.primary.model_id,
        )
        eng_ok = LunaSolWorkflowEngine(
            config=self.cfg, store=store_ok,
            transport=_DirectSolTransport("app/mod_a.py", "def compute_a(x: int) -> int:\n    return x * 2"),
            verifier=IsolatedProjectVerifier(), replay_only=True,
        )
        self.assertTrue(eng_ok.ensure_validated_plan(project_id="f_ok", contract=c_ok)[0])
        res_ok = eng_ok.execute_single_step(project_id="f_ok", workspace_dir=ws_ok, contract=c_ok)
        self.assertEqual(res_ok["action"], "TASK_COMPLETED")
        self.assertEqual(store_ok.list_promotion_journals("f_ok")[0]["status"], "COMMITTED")
        self.assertEqual((ws_ok / "RECOMMENDED_SYSTEM_CONFIG.json").read_bytes(), frozen_before)
        self.assertTrue(verify_freeze_manifest(repo_dir=ws_ok)["ok"])

        # Case B: Pre-promotion freeze failure aborts promotion before touching target file
        ws_pre = self.root / "ws_freeze_pre"
        c_pre = _build_realistic_synthetic_repo(ws_pre, verify_freeze=True, with_synthetic_freeze_manifest=True)
        orig_mod_a = (ws_pre / "app" / "mod_a.py").read_text(encoding="utf-8")
        # Tamper synthetic frozen file BEFORE promotion
        (ws_pre / "RECOMMENDED_SYSTEM_CONFIG.json").write_text('{"tampered": true}\n', encoding="utf-8")
        self.assertFalse(verify_freeze_manifest(repo_dir=ws_pre)["ok"])

        store_pre = ProjectStateStore(self.root / "freeze_pre.db")
        store_pre.create_or_load_project(
            project_id="f_pre", objective="Pre freeze fail", constraints=[], workspace_path=str(ws_pre),
            active_luna_model=self.cfg.luna.primary.model_id, active_sol_model=self.cfg.sol.primary.model_id,
        )
        eng_pre = LunaSolWorkflowEngine(
            config=self.cfg, store=store_pre,
            transport=_DirectSolTransport("app/mod_a.py", "def compute_a(x: int) -> int:\n    return x * 2"),
            verifier=IsolatedProjectVerifier(), replay_only=True,
        )
        self.assertTrue(eng_pre.ensure_validated_plan(project_id="f_pre", contract=c_pre)[0])
        res_pre = eng_pre.execute_single_step(project_id="f_pre", workspace_dir=ws_pre, contract=c_pre)
        self.assertEqual(res_pre["action"], "PROMOTION_ABORTED_FREEZE_FAILED")
        self.assertEqual(res_pre["status"], "FAILED_ESCALATED")
        self.assertEqual((ws_pre / "app" / "mod_a.py").read_text(encoding="utf-8"), orig_mod_a)
        self.assertEqual(store_pre.get_task("f_pre", "T1")["status"], "FAILED_ESCALATED")
        j_pre = store_pre.list_promotion_journals("f_pre")
        self.assertEqual(len(j_pre), 1)
        self.assertEqual(j_pre[0]["status"], "ROLLED_BACK")
        self.assertIn("PRE_PROMOTION_FREEZE_MANIFEST_FAILED", j_pre[0]["failure_reason"] or "")

        # Case C: Post-promotion freeze failure triggers transactional rollback & restores frozen artifact byte-for-byte!
        ws_post = self.root / "ws_freeze_post"
        c_post = _build_realistic_synthetic_repo(
            ws_post, verify_freeze=True, with_synthetic_freeze_manifest=True, allow_frozen_file_write=True
        )
        orig_frozen_py = (ws_post / "app" / "mod_frozen.py").read_bytes()
        self.assertTrue(verify_freeze_manifest(repo_dir=ws_post)["ok"])
        store_post = ProjectStateStore(self.root / "freeze_post.db")
        store_post.create_or_load_project(
            project_id="f_post", objective="Post freeze fail rollback", constraints=[], workspace_path=str(ws_post),
            active_luna_model=self.cfg.luna.primary.model_id, active_sol_model=self.cfg.sol.primary.model_id,
        )
        eng_post = LunaSolWorkflowEngine(
            config=self.cfg, store=store_post,
            transport=_DirectSolTransport("app/mod_frozen.py", "def frozen_val() -> int:\n    return 200"),
            verifier=IsolatedProjectVerifier(), replay_only=True,
        )
        self.assertTrue(eng_post.ensure_validated_plan(project_id="f_post", contract=c_post)[0])
        res_post = eng_post.execute_single_step(project_id="f_post", workspace_dir=ws_post, contract=c_post)
        self.assertEqual(res_post["action"], "PROMOTION_ROLLED_BACK_FREEZE_FAILED")
        self.assertEqual(res_post["status"], "FAILED_ESCALATED")
        self.assertEqual(res_post["rolled_back_files"], ["app/mod_frozen.py"])
        # Frozen artifact restored byte-for-byte AND freeze manifest is healthy again!
        self.assertEqual((ws_post / "app" / "mod_frozen.py").read_bytes(), orig_frozen_py)
        self.assertTrue(verify_freeze_manifest(repo_dir=ws_post)["ok"])
        self.assertEqual(store_post.get_task("f_post", "T1")["status"], "FAILED_ESCALATED")
        j_post = store_post.list_promotion_journals("f_post")
        self.assertEqual(len(j_post), 1)
        self.assertEqual(j_post[0]["status"], "ROLLED_BACK")
        self.assertIn("POST_PROMOTION_FREEZE_MANIFEST_FAILED", j_post[0]["failure_reason"] or "")

        # Case D: Backward compatibility when verify_freeze_manifest_on_promote=False (no manifest present)
        ws_compat = self.root / "ws_compat"
        c_compat = _build_realistic_synthetic_repo(ws_compat, verify_freeze=False, with_synthetic_freeze_manifest=False)
        self.assertFalse((ws_compat / "FROZEN_MODEL_SELECTION_MANIFEST.json").exists())
        store_compat = ProjectStateStore(self.root / "compat.db")
        store_compat.create_or_load_project(
            project_id="f_compat", objective="Default no-freeze compat", constraints=[], workspace_path=str(ws_compat),
            active_luna_model=self.cfg.luna.primary.model_id, active_sol_model=self.cfg.sol.primary.model_id,
        )
        eng_compat = LunaSolWorkflowEngine(
            config=self.cfg, store=store_compat,
            transport=_DirectSolTransport("app/mod_a.py", "def compute_a(x: int) -> int:\n    return x * 2"),
            verifier=IsolatedProjectVerifier(), replay_only=True,
        )
        self.assertTrue(eng_compat.ensure_validated_plan(project_id="f_compat", contract=c_compat)[0])
        res_compat = eng_compat.execute_single_step(project_id="f_compat", workspace_dir=ws_compat, contract=c_compat)
        self.assertEqual(res_compat["action"], "TASK_COMPLETED")
        self.assertEqual(store_compat.list_promotion_journals("f_compat")[0]["status"], "COMMITTED")

    def test_05_system_contract_protection_and_backward_schema_upgrade(self) -> None:
        """Read-only check of System verification_contract.json, legacy JSON contract parsing, and additive SQLite schema upgrade."""
        # The owner's own source tree: its contract must keep the private benchmark archive read-only.
        # A public copy has neither that contract nor the archive; the rest of this test runs everywhere.
        if ARCHIVE_PRESENT:
            sys_contract_path = REPO_ROOT / "verification_contract.json"
            self.assertTrue(sys_contract_path.is_file(), "System verification_contract.json missing")
            self.assertFalse((REPO_ROOT / "PROJECT_BRIEF.md").exists(), "PROJECT_BRIEF.md must not be created in Gap 1a")

            sys_contract = ProjectVerificationContract.from_json_file(sys_contract_path)
            self.assertEqual(sys_contract.allowed_write_paths, ())
            self.assertTrue(sys_contract.verify_freeze_manifest_on_promote)
            self.assertTrue(sys_contract.is_path_excluded("frontend/node_modules/pkg/a.js"))
            self.assertTrue(sys_contract.is_path_excluded("advanced_benchmark/freeze/FREEZE_MANIFEST.json"))
            self.assertTrue(sys_contract.is_path_excluded("benchmark.db"))
            self.assertTrue(sys_contract.is_path_excluded("state.db-wal"))

            mf = json.loads((REPO_ROOT / "FROZEN_MODEL_SELECTION_MANIFEST.json").read_text(encoding="utf-8"))
            ch_mf = json.loads((REPO_ROOT / "advanced_benchmark/freeze/FREEZE_MANIFEST.json").read_text(encoding="utf-8"))
            self.assertEqual(len(mf["frozen_repo_artifacts"]), 17)
            self.assertEqual(len(mf["historical_14_databases"]), 14)
            self.assertEqual(len(ch_mf["files"]), 175)

            for rel in mf["frozen_repo_artifacts"]:
                ok, _ = sys_contract.path_is_permitted(rel)
                self.assertFalse(ok, f"Frozen artifact writable in System contract: {rel}")
            for _name, info in mf["historical_14_databases"].items():
                raw_p = str(info["path"])
                ok_abs, _ = sys_contract.path_is_permitted(raw_p)
                self.assertFalse(ok_abs)
                p_obj = Path(raw_p).resolve()
                if str(p_obj).startswith(str(REPO_ROOT.resolve()) + os.sep):
                    rel_db = p_obj.relative_to(REPO_ROOT.resolve()).as_posix()
                    ok_rel, _ = sys_contract.path_is_permitted(rel_db)
                    self.assertFalse(ok_rel, f"In-repo DB writable: {rel_db}")
            for rel_ch in ch_mf["files"]:
                ok_ch, _ = sys_contract.path_is_permitted(f"advanced_benchmark/{rel_ch}")
                self.assertFalse(ok_ch, f"Challenge file writable: {rel_ch}")

        # Legacy contract without new optional keys parses with backward-compatible defaults
        legacy_path = self.root / "legacy_contract.json"
        legacy_path.write_text(
            json.dumps({
                "project_name": "LegacyPilot",
                "allowed_write_paths": ["ledger/"],
                "forbidden_paths": ["tests/", "verification_contract.json"],
                "acceptance_criteria": ["works"],
                "test_commands": [["python3", "-B", "-m", "unittest", "tests.test_app"]],
            }),
            encoding="utf-8",
        )
        legacy = ProjectVerificationContract.from_json_file(legacy_path)
        self.assertEqual(legacy.exclude_paths, DEFAULT_EXCLUDE_PATHS)
        self.assertEqual(legacy.read_only_context_paths, ())
        self.assertFalse(legacy.verify_freeze_manifest_on_promote)

        # Additive SQLite upgrade on a fresh temp DB with legacy promotion_journals / model_artifacts schema
        legacy_db = self.root / "legacy_upgrade.db"
        conn = sqlite3.connect(str(legacy_db))
        conn.executescript(
            """
            CREATE TABLE projects (
                project_id TEXT PRIMARY KEY, objective TEXT NOT NULL, constraints_json TEXT NOT NULL,
                workspace_path TEXT NOT NULL, status TEXT NOT NULL, active_luna_model TEXT NOT NULL,
                active_sol_model TEXT NOT NULL, created_at_utc TEXT NOT NULL, updated_at_utc TEXT NOT NULL,
                final_report_json TEXT
            );
            CREATE TABLE model_artifacts (
                artifact_id TEXT PRIMARY KEY, project_id TEXT NOT NULL, task_id TEXT, role TEXT NOT NULL,
                model_id TEXT NOT NULL, turn_type TEXT NOT NULL, response_origin TEXT NOT NULL,
                source_reference TEXT, decision_summary TEXT NOT NULL, payload_text TEXT NOT NULL,
                content_sha256 TEXT NOT NULL, created_at_utc TEXT NOT NULL
            );
            CREATE TABLE promotion_journals (
                journal_id TEXT PRIMARY KEY, project_id TEXT NOT NULL, task_id TEXT NOT NULL,
                task_revision INTEGER NOT NULL, scope_hash TEXT NOT NULL, artifact_id TEXT NOT NULL,
                artifact_sha256 TEXT NOT NULL, verification_id TEXT NOT NULL, status TEXT NOT NULL,
                backup_dir TEXT NOT NULL, file_manifest_json TEXT NOT NULL, created_at_utc TEXT NOT NULL,
                updated_at_utc TEXT NOT NULL
            );
            INSERT INTO projects VALUES ('p0','obj','[]','/tmp','INITIALIZED','m1','m2','t','t',NULL);
            INSERT INTO promotion_journals VALUES ('pjour_old','p0','T1',1,'sh','art1','sha1','ver1','COMMITTED','/tmp','{}','t','t');
            """
        )
        conn.commit()
        conn.close()

        upgraded_store = ProjectStateStore(legacy_db)
        rows = upgraded_store.list_promotion_journals("p0")
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["journal_id"], "pjour_old")
        self.assertIsNone(rows[0]["review_artifact_id"])
        self.assertIsNone(rows[0]["review_artifact_sha256"])
        self.assertIsNone(rows[0]["failure_reason"])


if __name__ == "__main__":
    unittest.main()

