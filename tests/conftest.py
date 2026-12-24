from __future__ import annotations

import pytest

from app.indexer import ChapterIndex
from tests.helpers import build_sample_index


@pytest.fixture(scope="session")
def index(tmp_path_factory: pytest.TempPathFactory) -> ChapterIndex:
    """In-memory index of the synthetic chapter, with fake (offline) embeddings."""
    return build_sample_index(tmp_path_factory.mktemp("index"))
