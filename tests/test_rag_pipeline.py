"""Unit tests covering every stage of the Document Q&A RAG pipeline."""

from pathlib import Path

import pytest

from app.config import Settings
from app.providers import ConfigurationError, create_chat_llm, create_embeddings
from app.rag_pipeline import (
    DocumentNotFoundError,
    DocumentQAPipeline,
    EmptyDocumentError,
    UnsupportedDocumentError,
)
from tests.conftest import RecordingFakeChatModel, build_minimal_pdf


def test_ingest_txt_chunks_and_answers_with_sources(
    tmp_path: Path,
    test_pipeline: DocumentQAPipeline,
    fake_llm: RecordingFakeChatModel,
) -> None:
    txt_file = tmp_path / "rag_architecture.txt"
    txt_file.write_text(
        (
            "Retrieval-Augmented Generation combines ChromaDB vector storage with an LLM API. "
            "First, documents are uploaded through FastAPI and split using RecursiveCharacterTextSplitter. "
            "Next, embeddings are generated for every text chunk.\n\n"
            "Unrelated footer section about gardening tomatoes and watering schedules in spring."
        ),
        encoding="utf-8",
    )

    ingest = test_pipeline.ingest_file(txt_file)
    assert ingest.filename == "rag_architecture.txt"
    assert ingest.file_type == "txt"
    assert ingest.chunk_count >= 2

    response = test_pipeline.answer_question("How does FastAPI and ChromaDB work in RAG?", top_k=2)
    assert response.retrieved_chunks == 2
    assert len(response.sources) == 2
    assert response.sources[0].filename == "rag_architecture.txt"
    assert "ChromaDB" in response.sources[0].excerpt
    assert "ChromaDB" in response.answer
    assert len(fake_llm.recorded_prompts) == 1


def test_ingest_pdf_preserves_page_numbers(
    tmp_path: Path,
    test_pipeline: DocumentQAPipeline,
) -> None:
    pdf_bytes = build_minimal_pdf(
        [
            "Page one introduces FastAPI endpoints for PDF document uploads.",
            "Page two explains semantic similarity search using ChromaDB embeddings.",
        ]
    )
    pdf_file = tmp_path / "guide.pdf"
    pdf_file.write_bytes(pdf_bytes)

    ingest = test_pipeline.ingest_file(pdf_file)
    assert ingest.file_type == "pdf"
    assert ingest.page_count == 2
    assert ingest.chunk_count >= 2

    response = test_pipeline.answer_question("How does ChromaDB semantic similarity search work?", top_k=1)
    assert response.retrieved_chunks == 1
    assert response.sources[0].filename == "guide.pdf"
    assert response.sources[0].page == 2


def test_list_filter_and_delete_documents(
    tmp_path: Path,
    test_pipeline: DocumentQAPipeline,
    test_settings: Settings,
) -> None:
    test_settings.ensure_directories()
    doc_a = test_settings.upload_dir / "docA_alpha.txt"
    doc_b = test_settings.upload_dir / "docB_beta.txt"
    doc_a.write_text("Python FastAPI powers the backend upload endpoint.", encoding="utf-8")
    doc_b.write_text("ChromaDB stores vector embeddings for semantic retrieval.", encoding="utf-8")

    res_a = test_pipeline.ingest_file(doc_a, original_filename="alpha.txt", document_id="docA")
    res_b = test_pipeline.ingest_file(doc_b, original_filename="beta.txt", document_id="docB")

    docs = test_pipeline.list_documents()
    assert {doc.document_id for doc in docs} == {res_a.document_id, res_b.document_id}

    scoped = test_pipeline.answer_question("What powers the backend?", document_id="docA")
    assert scoped.retrieved_chunks >= 1
    assert all(src.document_id == "docA" for src in scoped.sources)

    deleted_chunks = test_pipeline.delete_document("docA")
    assert deleted_chunks == res_a.chunk_count
    assert not doc_a.exists()
    assert [doc.document_id for doc in test_pipeline.list_documents()] == ["docB"]

    with pytest.raises(DocumentNotFoundError):
        test_pipeline.delete_document("nonexistent")


def test_empty_knowledge_base_returns_helpful_message(
    test_pipeline: DocumentQAPipeline,
    fake_llm: RecordingFakeChatModel,
) -> None:
    response = test_pipeline.answer_question("What is inside the document?")
    assert response.retrieved_chunks == 0
    assert response.sources == []
    assert "upload a PDF or TXT file" in response.answer
    assert len(fake_llm.recorded_prompts) == 0


def test_rejects_unsupported_and_empty_documents(
    tmp_path: Path,
    test_pipeline: DocumentQAPipeline,
) -> None:
    csv_file = tmp_path / "data.csv"
    csv_file.write_text("a,b\n1,2\n", encoding="utf-8")
    with pytest.raises(UnsupportedDocumentError):
        test_pipeline.ingest_file(csv_file)

    blank_txt = tmp_path / "blank.txt"
    blank_txt.write_text("   \n\t  ", encoding="utf-8")
    with pytest.raises(EmptyDocumentError):
        test_pipeline.ingest_file(blank_txt)


def test_provider_configuration_validation() -> None:
    missing_key_settings = Settings(
        llm_provider="openai",
        embedding_provider="openai",
        openai_api_key="your_openai_api_key_here",
    )
    with pytest.raises(ConfigurationError):
        create_embeddings(missing_key_settings)
    with pytest.raises(ConfigurationError):
        create_chat_llm(missing_key_settings)

    with pytest.raises(ValueError):
        Settings(chunk_size=200, chunk_overlap=200)


def test_persistent_chromadb_storage_survives_reinitialization(
    tmp_path: Path,
    test_settings: Settings,
) -> None:
    txt_file = tmp_path / "persisted.txt"
    txt_file.write_text(
        "ChromaDB persists embeddings and document chunks on disk between restarts.",
        encoding="utf-8",
    )

    from tests.conftest import DeterministicHashEmbeddings, RecordingFakeChatModel

    writer_pipeline = DocumentQAPipeline(
        settings=test_settings,
        embeddings=DeterministicHashEmbeddings(),
        llm=RecordingFakeChatModel(),
    )
    ingest = writer_pipeline.ingest_file(txt_file)
    assert ingest.chunk_count == 1

    reader_pipeline = DocumentQAPipeline(
        settings=test_settings,
        embeddings=DeterministicHashEmbeddings(),
        llm=RecordingFakeChatModel(),
    )
    docs = reader_pipeline.list_documents()
    assert len(docs) == 1
    assert docs[0].document_id == ingest.document_id

    response = reader_pipeline.answer_question("Where does ChromaDB persist embeddings?")
    assert response.retrieved_chunks == 1
    assert "persists embeddings" in response.answer
