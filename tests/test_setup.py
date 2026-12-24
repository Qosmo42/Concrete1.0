from pathlib import Path

import pytest

from market_pulse import preflight
from market_pulse.ollama_client import AnalysisError
import setup_windows


@pytest.mark.parametrize("executable,expected_status", [(None, 2), (Path("ollama.exe"), 3)])
def test_preflight_distinguishes_missing_install_and_stopped_server(monkeypatch, capsys,
                                                                 executable, expected_status):
    def offline(self):
        raise AnalysisError("offline")

    monkeypatch.setattr(preflight, "ollama_executable", lambda: executable)
    monkeypatch.setattr(preflight.OllamaClient, "models", offline)
    assert preflight.check_model("qwen3:8b") == expected_status
    assert ("not detected" if executable is None else "server is unavailable") in capsys.readouterr().out


def test_preflight_detects_selected_model_not_installed(monkeypatch, capsys):
    monkeypatch.setattr(preflight, "ollama_executable", lambda: None)
    monkeypatch.setattr(preflight.OllamaClient, "models", lambda self: ["qwen3:4b"])
    assert preflight.check_model("qwen3:8b") == 4
    assert "qwen3:8b" in capsys.readouterr().out


def test_preflight_checks_model_is_local(monkeypatch, capsys):
    monkeypatch.setattr(preflight, "ollama_executable", lambda: None)
    monkeypatch.setattr(preflight.OllamaClient, "models", lambda self: ["qwen3:8b"])
    monkeypatch.setattr(preflight.OllamaClient, "ensure_available", lambda self: None)
    assert preflight.check_model("qwen3:8b") == 0
    assert "ready" in capsys.readouterr().out

    def unavailable(self):
        raise AnalysisError("not local")

    monkeypatch.setattr(preflight.OllamaClient, "ensure_available", unavailable)
    assert preflight.check_model("qwen3:8b") == 5


def test_dependency_checker_detects_missing_or_wrong_version(monkeypatch, capsys):
    monkeypatch.setattr(setup_windows, "locked_versions", lambda: {"streamlit": "0.0.0"})
    assert setup_windows.check_dependencies() == 1
    assert "streamlit" in capsys.readouterr().out
    monkeypatch.setattr(setup_windows, "locked_versions", lambda: {"market-pulse-missing-test": "1.0"})
    assert setup_windows.check_dependencies() == 1
    assert "market-pulse-missing-test" in capsys.readouterr().out


def test_locked_requirements_include_runtime_and_test_packages():
    lock = setup_windows.locked_versions()
    assert {"streamlit", "pandas", "openpyxl", "plotly", "reportlab", "pytest", "pypdf",
            "pydantic", "requests", "arabic-reshaper", "python-bidi"} <= lock.keys()
