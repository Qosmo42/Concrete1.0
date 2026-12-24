"""Integration tests for the FastAPI REST endpoints and web UI."""

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.rag_pipeline import DocumentQAPipeline
from tests.conftest import build_minimal_pdf


def test_health_and_ui_routes(
    test_settings: Settings,
    test_pipeline: DocumentQAPipeline,
) -> None:
    app = create_app(settings=test_settings, pipeline=test_pipeline)
    with TestClient(app) as client:
        ui_res = client.get("/")
        assert ui_res.status_code == 200
        assert "Document Q&amp;A AI Agent" in ui_res.text

        static_res = client.get("/static/app.js")
        assert static_res.status_code == 200

        docs_res = client.get("/docs")
        assert docs_res.status_code == 200

        health_res = client.get("/api/health")
        assert health_res.status_code == 200
        data = health_res.json()
        assert data["status"] == "ok"
        assert data["llm_provider"] == "openai"
        assert data["total_documents"] == 0


def test_upload_list_ask_and_delete_workflow(
    test_settings: Settings,
    test_pipeline: DocumentQAPipeline,
) -> None:
    app = create_app(settings=test_settings, pipeline=test_pipeline)
    pdf_bytes = build_minimal_pdf(
        [
            "LangChain RecursiveCharacterTextSplitter splits documents into overlapping chunks.",
            "FastAPI handles file uploads and serves question answering APIs.",
        ]
    )

    with TestClient(app) as client:
        upload_res = client.post(
            "/api/documents/upload",
            files={"file": ("architecture.pdf", pdf_bytes, "application/pdf")},
        )
        assert upload_res.status_code == 201
        uploaded = upload_res.json()
        assert uploaded["filename"] == "architecture.pdf"
        assert uploaded["file_type"] == "pdf"
        assert uploaded["page_count"] == 2
        assert uploaded["chunk_count"] >= 2
        doc_id = uploaded["document_id"]

        list_res = client.get("/api/documents")
        assert list_res.status_code == 200
        listed = list_res.json()
        assert listed["total_documents"] == 1
        assert listed["documents"][0]["document_id"] == doc_id

        ask_res = client.post(
            "/api/ask",
            json={
                "question": "Which splitter divides documents into overlapping chunks?",
                "top_k": 2,
                "document_id": doc_id,
            },
        )
        assert ask_res.status_code == 200
        answer_payload = ask_res.json()
        assert answer_payload["retrieved_chunks"] >= 1
        assert answer_payload["sources"][0]["filename"] == "architecture.pdf"
        assert "RecursiveCharacterTextSplitter" in answer_payload["answer"]

        del_res = client.delete(f"/api/documents/{doc_id}")
        assert del_res.status_code == 200
        assert del_res.json()["deleted_chunks"] == uploaded["chunk_count"]

        after_del = client.get("/api/documents").json()
        assert after_del["total_documents"] == 0


def test_upload_and_ask_validation_errors(
    test_settings: Settings,
    test_pipeline: DocumentQAPipeline,
) -> None:
    app = create_app(settings=test_settings, pipeline=test_pipeline)
    with TestClient(app) as client:
        bad_ext = client.post(
            "/api/documents/upload",
            files={"file": ("script.py", b"print('hi')", "text/plain")},
        )
        assert bad_ext.status_code == 400

        empty_txt = client.post(
            "/api/documents/upload",
            files={"file": ("empty.txt", b"", "text/plain")},
        )
        assert empty_txt.status_code == 400

        blank_q = client.post("/api/ask", json={"question": "   "})
        assert blank_q.status_code == 400

        missing_doc = client.delete("/api/documents/does_not_exist")
        assert missing_doc.status_code == 404


def test_missing_api_key_returns_503_on_upload(test_settings: Settings) -> None:
    unconfigured_settings = test_settings.model_copy(
        update={"openai_api_key": None, "embedding_provider": "openai"}
    )
    app = create_app(settings=unconfigured_settings)
    with TestClient(app) as client:
        res = client.post(
            "/api/documents/upload",
            files={"file": ("notes.txt", b"Sample RAG notes.", "text/plain")},
        )
        assert res.status_code == 503
        assert "OPENAI_API_KEY" in res.json()["detail"]
