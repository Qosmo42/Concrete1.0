"""Shared fixtures, deterministic embeddings, fake LLM, and PDF helpers for tests."""

from __future__ import annotations

import hashlib
import math
from pathlib import Path
from typing import Any

import chromadb
from langchain_core.callbacks import CallbackManagerForLLMRun
from langchain_core.embeddings import Embeddings
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage
from langchain_core.outputs import ChatGeneration, ChatResult
import pytest

from app.config import Settings
from app.rag_pipeline import DocumentQAPipeline


class DeterministicHashEmbeddings(Embeddings):
    """Lightweight offline embedding model that maps token overlap into fixed vectors."""

    def __init__(self, dimensions: int = 64) -> None:
        self.dimensions = dimensions

    def _embed(self, text: str) -> list[float]:
        vec = [0.0] * self.dimensions
        tokens = [tok.strip(".,!?;:\"'()[]{}").lower() for tok in text.split()]
        for token in tokens:
            if not token:
                continue
            digest = hashlib.sha256(token.encode("utf-8")).digest()
            bucket = int.from_bytes(digest[:4], "big") % self.dimensions
            sign = 1.0 if digest[4] % 2 == 0 else -1.0
            vec[bucket] += sign

        norm = math.sqrt(sum(v * v for v in vec))
        if norm == 0.0:
            vec[0] = 1.0
            return vec
        return [v / norm for v in vec]

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [self._embed(text) for text in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._embed(text)


class RecordingFakeChatModel(BaseChatModel):
    """Deterministic chat model that records prompts and answers from retrieved context."""

    recorded_prompts: list[list[BaseMessage]] = []

    @property
    def _llm_type(self) -> str:
        return "recording-fake-chat"

    def _generate(
        self,
        messages: list[BaseMessage],
        stop: list[str] | None = None,
        run_manager: CallbackManagerForLLMRun | None = None,
        **kwargs: Any,
    ) -> ChatResult:
        self.recorded_prompts.append(messages)
        human_content = str(messages[-1].content) if messages else ""
        # Extract the first retrieved snippet so assertions can verify grounded output.
        marker = "Retrieved Document Context:\n"
        context_preview = ""
        if marker in human_content:
            after_marker = human_content.split(marker, 1)[1]
            context_block = after_marker.split("\n\nUser Question:", 1)[0]
            lines = [line for line in context_block.splitlines() if not line.startswith("[Source")]
            context_preview = " ".join(lines).strip()[:160]

        reply = (
            f"Based on the retrieved documents: {context_preview}"
            if context_preview
            else "No relevant context was provided."
        )
        return ChatResult(generations=[ChatGeneration(message=AIMessage(content=reply))])


def build_minimal_pdf(pages: list[str]) -> bytes:
    """Create a valid multi-page PDF byte payload containing extractable ASCII text."""
    objects: list[bytes] = []

    # Object 1: Catalog
    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")

    # Reserve Object 2 for Pages tree and Object 3 for Helvetica font.
    page_obj_nums: list[int] = []
    next_obj = 4
    page_objects: list[bytes] = []

    for page_text in pages:
        page_num = next_obj
        content_num = next_obj + 1
        next_obj += 2
        page_obj_nums.append(page_num)

        escaped = (
            page_text.replace("\\", "\\\\")
            .replace("(", "\\(")
            .replace(")", "\\)")
        )
        stream = f"BT\n/F1 12 Tf\n72 720 Td\n({escaped}) Tj\nET\n".encode("latin-1")

        page_objects.append(
            f"{page_num} 0 obj\n"
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {content_num} 0 R >>\n"
            f"endobj\n".encode("latin-1")
        )
        page_objects.append(
            f"{content_num} 0 obj\n<< /Length {len(stream)} >>\nstream\n".encode("latin-1")
            + stream
            + b"endstream\nendobj\n"
        )

    kids = " ".join(f"{num} 0 R" for num in page_obj_nums)
    objects.append(
        f"2 0 obj\n<< /Type /Pages /Kids [{kids}] /Count {len(page_obj_nums)} >>\nendobj\n".encode(
            "latin-1"
        )
    )
    objects.append(
        b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n"
    )
    objects.extend(page_objects)

    pdf = bytearray(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(len(pdf))
        pdf.extend(obj)

    xref_pos = len(pdf)
    pdf.extend(f"xref\n0 {len(objects) + 1}\n".encode("latin-1"))
    pdf.extend(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        pdf.extend(f"{offset:010d} 00000 n \n".encode("latin-1"))

    pdf.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
        f"startxref\n{xref_pos}\n%%EOF\n".encode("latin-1")
    )
    return bytes(pdf)


@pytest.fixture
def test_settings(tmp_path: Path) -> Settings:
    """Create isolated settings inside pytest's temporary directory."""
    return Settings(
        openai_api_key="sk-test-placeholder-not-used",
        chunk_size=180,
        chunk_overlap=30,
        top_k=3,
        upload_dir=tmp_path / "uploads",
        chroma_persist_dir=tmp_path / "chroma_db",
        chroma_collection_name=f"test_collection_{tmp_path.name}",
    )


@pytest.fixture
def fake_llm() -> RecordingFakeChatModel:
    """Return a fresh fake chat model instance for each test."""
    return RecordingFakeChatModel()


@pytest.fixture
def test_pipeline(
    test_settings: Settings,
    fake_llm: RecordingFakeChatModel,
) -> DocumentQAPipeline:
    """Build a DocumentQAPipeline backed by EphemeralClient and deterministic test models."""
    chroma_client = chromadb.EphemeralClient()
    return DocumentQAPipeline(
        settings=test_settings,
        embeddings=DeterministicHashEmbeddings(),
        llm=fake_llm,
        chroma_client=chroma_client,
    )
