from pathlib import Path

import pytest

from rfp_responder.knowledge import KnowledgeIndex
from rfp_responder.providers import StubProvider

ROOT = Path(__file__).resolve().parent.parent
BANK_RFP = ROOT / "rfps" / "harbourline-bank-private-llm-rfp.md"
RFI = ROOT / "rfps" / "regional-services-data-platform-rfi.md"


@pytest.fixture(autouse=True)
def _offline(monkeypatch):
    for key in ("OPENAI_API_KEY", "MISTRAL_API_KEY", "ANTHROPIC_API_KEY", "LLM_PROVIDER"):
        monkeypatch.delenv(key, raising=False)


@pytest.fixture(scope="session")
def index() -> KnowledgeIndex:
    return KnowledgeIndex.from_dir(ROOT / "knowledge")


@pytest.fixture
def stub() -> StubProvider:
    return StubProvider(latency_scale=0.0)
