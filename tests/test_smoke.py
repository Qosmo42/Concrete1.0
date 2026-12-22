"""M0 smoke test: the package imports, exposes a version, and the eval
runner stub is importable. Proves the engineering baseline is wired."""

from __future__ import annotations

import importlib

import rag_engine


def test_package_imports_and_has_version() -> None:
    assert rag_engine.__version__ == "0.1.0"


def test_eval_runner_importable() -> None:
    mod = importlib.import_module("rag_engine.eval.runner")
    assert hasattr(mod, "main")
