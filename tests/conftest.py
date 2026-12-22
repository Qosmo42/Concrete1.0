import importlib.util
import sys
from pathlib import Path
import pytest
from fl_agent import contract,note_codec

ROOT=Path(__file__).resolve().parents[1]
@pytest.fixture
def isolated(tmp_path,monkeypatch):
    monkeypatch.setenv("FL_AGENT_HOME",str(tmp_path/"state"))
    monkeypatch.setenv("CODEX_HOME",str(tmp_path/"codex"))
    return tmp_path

@pytest.fixture
def host(monkeypatch):
    monkeypatch.setitem(sys.modules,"fl_agent_contract",contract)
    monkeypatch.setitem(sys.modules,"fl_agent_note_codec",note_codec)
    spec=importlib.util.spec_from_file_location("fl_test_host",ROOT/"src/fl_agent/resources/fl_agent_runtime.py")
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    return module
