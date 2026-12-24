"""Synthetic role configuration for the product tests.

The product tests need a working Luna/Sol configuration. They must not need the private model-selection archive
(RECOMMENDED_SYSTEM_CONFIG.json and its freeze manifest), which a public copy of Deciplain does not carry.

This module builds that configuration the way the product builds it for any installation: a
`deciplain.intelligence/1` document, checked by `validate_document` and turned into the engine's configuration by
`build_system_config` (integration/runtime_config.py). The document is written by hand. It describes the FloodGate
route layout that the original FloodGate transport and its offline reference tariffs
(`build_frozen_reference_verified_tariffs`) are written for, so the tests keep exercising the same model routes,
token limits and time limits. It contains no benchmark results, scores or evidence, and it reads no file.

    synthetic_system_config()                 -> the engine configuration object (what the tests used to load)
    synthetic_intelligence_document()         -> a fresh copy of the unsigned document
    install_synthetic_configuration(root)     -> signs and writes it into a state folder, as Settings would
"""

from __future__ import annotations

import copy
from pathlib import Path
from typing import Any, Dict, Optional

from integration import runtime_config as rc
from integration.frozen_config import FrozenSystemConfig

_LUNA_TIMEOUTS = {"connect": 30.0, "initial_response": 180.0, "stream_inactivity": 60.0, "overall_deadline": 480.0}
_SOL_TIMEOUTS = {"connect": 30.0, "initial_response": 180.0, "stream_inactivity": 180.0, "overall_deadline": 900.0}


def _route(model_id: str, display_name: str, vendor: str, oneshot: int, correction: int,
           timeouts: Dict[str, float], provisional_status: Optional[str] = None) -> Dict[str, Any]:
    return {
        "model_id": model_id,
        "display_name": display_name,
        "vendor": vendor,
        "enabled": True,
        "routing_group": "Standard",
        "endpoint": "/v1/chat/completions",
        "protocol_conversion": False,
        "streaming": True,
        "max_output_tokens_oneshot": oneshot,
        "max_output_tokens_correction": correction,
        "timeouts_seconds": dict(timeouts),
        "provisional_status": provisional_status,
    }


_DOCUMENT: Dict[str, Any] = {
    "schema": rc.SCHEMA,
    "origin": "user_configuration",
    "providers": [
        {
            "id": rc.LEGACY_FLOODGATE_PROFILE_ID,
            "label": "FloodGate",
            "adapter": "floodgate",
            "base_url": rc.LEGACY_FLOODGATE_BASE_URL,
            "credential": {"source": "keyring", "required": True, "env_var": None,
                           "keyring_id": rc.LEGACY_FLOODGATE_PROFILE_ID,
                           "bound_origin": rc.endpoint_origin(rc.LEGACY_FLOODGATE_BASE_URL)},
        }
    ],
    "roles": {
        "luna": {
            "provider": rc.LEGACY_FLOODGATE_PROFILE_ID,
            "primary": _route("deepseek-v4.1-flash", "DeepSeek V4.1 Flash", "DeepSeek", 16384, 32768, _LUNA_TIMEOUTS),
            "fallback": _route("glm-5.3-flash", "GLM-5.3 Flash", "Z.ai", 32768, 65536, _LUNA_TIMEOUTS),
        },
        "sol": {
            "provider": rc.LEGACY_FLOODGATE_PROFILE_ID,
            "primary": _route("glm-5.4", "GLM-5.4", "Z.ai", 65536, 65536, _SOL_TIMEOUTS,
                              provisional_status="PROVISIONAL_SELECTION_ONLY_NOT_PRODUCTION_QUALIFIED"),
            "disabled_candidates": [
                {"model_id": "gemini-4-argon", "display_name": "Gemini 4 Argon", "vendor": "Google",
                 "status": "CONDITIONAL_FALLBACK_CANDIDATE_DISABLED",
                 "enablement_prerequisites": ["explicit_owner_enablement_signoff"]},
            ],
        },
    },
}


def synthetic_intelligence_document() -> Dict[str, Any]:
    return copy.deepcopy(_DOCUMENT)


def synthetic_system_config() -> FrozenSystemConfig:
    doc = synthetic_intelligence_document()
    return rc.build_system_config(rc.validate_document(doc), fingerprint=rc.config_fingerprint(doc),
                                  origin="user_configuration")


def install_synthetic_configuration(state_root: str | Path, *, boundary: Any = None) -> Path:
    """Signs the document with the state folder's operator key (or `boundary`) and writes it, as Settings does."""
    sroot = Path(state_root).expanduser().resolve()
    b = rc._boundary_for(sroot, boundary)
    b.ensure_key_initialized()  # the runtime creates the same key on start; it keeps an existing one
    return rc.write_operational_config(sroot, synthetic_intelligence_document(), boundary=b)


# ---------------------------------------------------------------------------------------------- benchmark archive
# The private benchmark archive (frozen model selection, its manifest, challenge files and historical databases) is
# in the owner's source tree only. Product tests that end with "the archive is untouched" use the helper below.

from integration.freeze_selection import MANIFEST_PATH as _MANIFEST_PATH, REPO_DIR as _REPO_DIR, verify_freeze_manifest

ARCHIVE_PRESENT = _MANIFEST_PATH.is_file() and (_REPO_DIR / "RECOMMENDED_SYSTEM_CONFIG.json").is_file()
ARCHIVE_ABSENT_REASON = "this source tree carries no private benchmark archive (public copy)"
_ARCHIVE_ONLY_PATHS = ("RECOMMENDED_SYSTEM_CONFIG.json", "FROZEN_MODEL_SELECTION_MANIFEST.json", "advanced_benchmark",
                       "benchmark.db")


def benchmark_archive_integrity() -> Dict[str, Any]:
    """Where the archive is present: the full read-only `verify_freeze_manifest()`, unchanged. Where it is absent:
    checks that nothing created any part of it, and says the archive is absent (never claims it was verified)."""
    if ARCHIVE_PRESENT:
        return verify_freeze_manifest()
    created = [p for p in _ARCHIVE_ONLY_PATHS if (_REPO_DIR / p).exists()]
    return {"ok": not created, "archive_present": False, "unexpected_archive_paths": created}


# ---------------------------------------------------------------------------
# Private benchmark tooling
# ---------------------------------------------------------------------------
# The benchmark runner, its command line, evaluator, reports and web application are private: the public copy of
# Deciplain does not carry them. A product test that also has a part exercising that tooling imports it through
# private_benchmark(). In the private tree the import is made as usual and any error in it fails the test. Only when
# the module's file is absent from the tree (the public copy) is the test skipped, with the reason.

PRIVATE_BENCHMARK_ABSENT_REASON = "private benchmark tooling ({}) is not part of the public copy"


def private_benchmark_present(module: str) -> bool:
    import importlib.util

    try:
        return importlib.util.find_spec(module) is not None
    except ModuleNotFoundError:
        return False


def private_benchmark(module: str):
    """Imports a private benchmark-tooling module, or skips the calling test when the tree does not carry it."""
    import importlib
    import unittest

    import sys

    # Resolve from this tree, even if an archive script has put another folder first on sys.path.
    root = str(Path(__file__).resolve().parent.parent)
    if not sys.path or sys.path[0] != root:
        sys.path.insert(0, root)
    if not private_benchmark_present(module):
        raise unittest.SkipTest(PRIVATE_BENCHMARK_ABSENT_REASON.format(module))
    loaded = importlib.import_module(module)
    origin = str(Path(getattr(loaded, "__file__", "") or root).resolve())
    if not origin.startswith(root + "/"):
        raise ImportError(f"{module} was loaded from outside this tree: {origin}")
    return loaded


# ---------------------------------------------------------------------------
# Sample prompts (input data for the FloodGate-compatible client tests)
# ---------------------------------------------------------------------------
SAMPLE_SCENARIOS_DIR = Path(__file__).resolve().parent.parent / "scenarios" / "fixtures"
_SCENARIO_REQUIRED_KEYS = ("id", "group", "category", "title", "description", "system_prompt", "user_prompt",
                           "expected_output_format")


class SampleScenarios:
    """The six sample prompts in scenarios/fixtures, read as models.Scenario objects.

    Same reading as the private benchmark ScenarioLoader, without its rubric check (benchmark scoring, which the public
    copy does not carry). tests/test_scenarios.py proves, in the private tree, that both give identical objects.
    """

    def __init__(self, fixtures_dir: Optional[Path] = None) -> None:
        import json

        from models import Scenario

        self._scenarios: Dict[str, Any] = {}
        for path in sorted(Path(fixtures_dir or SAMPLE_SCENARIOS_DIR).glob("**/*.json")):
            data = json.loads(path.read_text(encoding="utf-8"))
            missing = [k for k in _SCENARIO_REQUIRED_KEYS if k not in data]
            if missing:
                raise ValueError(f"sample scenario {path.name} misses {missing}")
            self._scenarios[data["id"]] = Scenario(
                id=data["id"], group=data["group"].upper(), category=data["category"], title=data["title"],
                description=data["description"], system_prompt=data["system_prompt"], user_prompt=data["user_prompt"],
                expected_output_format=data["expected_output_format"], assertions=data.get("assertions", []),
                scoring_rubric=data.get("scoring_rubric", {}), version=data.get("version", "1.0.0"),
            )
        if not self._scenarios:
            raise FileNotFoundError(f"no sample scenarios in {fixtures_dir or SAMPLE_SCENARIOS_DIR}")

    def get(self, scenario_id: str) -> Any:
        return self._scenarios.get(scenario_id)

    def list_all(self) -> list:
        return list(self._scenarios.values())

    def list_by_group(self, group: str) -> list:
        g = group.upper()
        return self.list_all() if g in ("ALL", "*") else [s for s in self._scenarios.values() if s.group == g]


def public_role_text(text: str) -> str:
    """Frontend source with the role-name constants resolved, so plain-language checks read like the screen.

    The public role names (Guide for luna, Architect for sol; owner decision of 18 December 2026) live in
    frontend/src/roleNames.ts and integration/role_names.py; the source refers to them as GUIDE and ARCHITECT."""
    from integration.role_names import ARCHITECT, GUIDE
    for expr, name in (("${GUIDE}", GUIDE), ("{GUIDE}", GUIDE), ("${ARCHITECT}", ARCHITECT), ("{ARCHITECT}", ARCHITECT)):
        text = text.replace(expr, name)
    return text
