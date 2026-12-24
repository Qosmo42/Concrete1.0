"""FastAPI application exposing Document Q&A RAG APIs and the web interface."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path
import uuid

from fastapi import FastAPI, File, HTTPException, Request, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import Settings, get_settings
from app.models import (
    DeleteDocumentResponse,
    DocumentListResponse,
    HealthResponse,
    QuestionRequest,
    QuestionResponse,
    UploadResponse,
)
from app.providers import (
    ConfigurationError,
    active_embedding_model_name,
    active_llm_model_name,
)
from app.rag_pipeline import (
    SUPPORTED_EXTENSIONS,
    DocumentNotFoundError,
    DocumentQAPipeline,
    EmptyDocumentError,
    UnsupportedDocumentError,
)


STATIC_DIR = Path(__file__).resolve().parent.parent / "static"


def _get_pipeline(request: Request) -> DocumentQAPipeline:
    """Return the active RAG pipeline from FastAPI app state."""
    pipeline: DocumentQAPipeline | None = getattr(request.app.state, "pipeline", None)
    if pipeline is None:
        pipeline = DocumentQAPipeline(request.app.state.settings)
        request.app.state.pipeline = pipeline
    return pipeline


def create_app(
    settings: Settings | None = None,
    pipeline: DocumentQAPipeline | None = None,
) -> FastAPI:
    """Build and configure the FastAPI application instance."""
    resolved_settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(fastapi_app: FastAPI):
        if getattr(fastapi_app.state, "pipeline", None) is None:
            fastapi_app.state.pipeline = DocumentQAPipeline(fastapi_app.state.settings)
        yield

    fastapi_app = FastAPI(
        title=resolved_settings.app_name,
        description=(
            "Retrieval-Augmented Generation (RAG) API allowing users to upload PDF and TXT "
            "documents, index semantic embeddings in ChromaDB, and ask grounded questions."
        ),
        version="1.0.0",
        lifespan=lifespan,
    )
    fastapi_app.state.settings = resolved_settings
    fastapi_app.state.pipeline = pipeline

    if STATIC_DIR.is_dir():
        fastapi_app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

    @fastapi_app.get("/", include_in_schema=False)
    async def serve_ui():
        """Serve the single-page Document Q&A web interface."""
        index_path = STATIC_DIR / "index.html"
        if not index_path.is_file():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Web UI assets were not found.",
            )
        return FileResponse(index_path)

    @fastapi_app.get("/api/health", response_model=HealthResponse, tags=["System"])
    async def health_check(request: Request) -> HealthResponse:
        """Return service health, active model providers, and ChromaDB counts."""
        active_pipeline = _get_pipeline(request)
        active_settings: Settings = request.app.state.settings
        total_docs, total_chunks = await run_in_threadpool(active_pipeline.get_stats)
        return HealthResponse(
            status="ok",
            llm_provider=active_settings.llm_provider,
            llm_model=active_llm_model_name(active_settings),
            embedding_provider=active_settings.embedding_provider,
            embedding_model=active_embedding_model_name(active_settings),
            total_documents=total_docs,
            total_chunks=total_chunks,
        )

    @fastapi_app.post(
        "/api/documents/upload",
        response_model=UploadResponse,
        status_code=status.HTTP_201_CREATED,
        tags=["Documents"],
    )
    async def upload_document(
        request: Request,
        file: UploadFile = File(..., description="PDF or TXT document to index"),
    ) -> UploadResponse:
        """Upload a PDF or TXT document, extract text, chunk it, and store embeddings in ChromaDB."""
        if not file.filename:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded file must include a filename.",
            )

        safe_name = Path(file.filename).name
        suffix = Path(safe_name).suffix.lower()
        if suffix not in SUPPORTED_EXTENSIONS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported file type '{suffix}'. Allowed extensions: .pdf, .txt.",
            )

        active_settings: Settings = request.app.state.settings
        active_settings.ensure_directories()

        content = await file.read()
        if not content:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded file is empty.",
            )

        max_bytes = active_settings.max_upload_size_mb * 1024 * 1024
        if len(content) > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail=(
                    f"File exceeds the maximum allowed size of "
                    f"{active_settings.max_upload_size_mb} MB."
                ),
            )

        doc_id = uuid.uuid4().hex[:12]
        stored_path = active_settings.upload_dir / f"{doc_id}_{safe_name}"
        stored_path.write_bytes(content)

        active_pipeline = _get_pipeline(request)
        try:
            result = await run_in_threadpool(
                active_pipeline.ingest_file,
                stored_path,
                original_filename=safe_name,
                document_id=doc_id,
            )
        except (UnsupportedDocumentError, EmptyDocumentError) as exc:
            stored_path.unlink(missing_ok=True)
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        except ConfigurationError as exc:
            stored_path.unlink(missing_ok=True)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=str(exc),
            ) from exc
        except Exception as exc:
            stored_path.unlink(missing_ok=True)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Failed to process document: {exc}",
            ) from exc

        return UploadResponse(
            document_id=result.document_id,
            filename=result.filename,
            file_type=result.file_type,
            file_size_bytes=len(content),
            page_count=result.page_count,
            chunk_count=result.chunk_count,
            message=(
                f"Indexed '{result.filename}' into {result.chunk_count} chunks "
                "in ChromaDB."
            ),
        )

    @fastapi_app.get("/api/documents", response_model=DocumentListResponse, tags=["Documents"])
    async def list_documents(request: Request) -> DocumentListResponse:
        """List all indexed documents and their chunk counts."""
        active_pipeline = _get_pipeline(request)
        documents = await run_in_threadpool(active_pipeline.list_documents)
        total_chunks = sum(doc.chunk_count for doc in documents)
        return DocumentListResponse(
            documents=documents,
            total_documents=len(documents),
            total_chunks=total_chunks,
        )

    @fastapi_app.delete(
        "/api/documents/{document_id}",
        response_model=DeleteDocumentResponse,
        tags=["Documents"],
    )
    async def delete_document(request: Request, document_id: str) -> DeleteDocumentResponse:
        """Remove a document's vectors from ChromaDB and delete its uploaded file."""
        active_pipeline = _get_pipeline(request)
        try:
            deleted_chunks = await run_in_threadpool(active_pipeline.delete_document, document_id)
        except DocumentNotFoundError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

        return DeleteDocumentResponse(
            document_id=document_id,
            deleted_chunks=deleted_chunks,
            message=f"Deleted document '{document_id}' ({deleted_chunks} chunks removed).",
        )

    @fastapi_app.post("/api/ask", response_model=QuestionResponse, tags=["Q&A"])
    async def ask_question(request: Request, payload: QuestionRequest) -> QuestionResponse:
        """Embed the question, run similarity search in ChromaDB, and generate an LLM answer."""
        if not payload.question.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Question must not be blank.",
            )

        active_pipeline = _get_pipeline(request)
        try:
            return await run_in_threadpool(
                active_pipeline.answer_question,
                payload.question,
                top_k=payload.top_k,
                document_id=payload.document_id,
            )
        except ConfigurationError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=str(exc),
            ) from exc
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Failed to generate answer: {exc}",
            ) from exc

    return fastapi_app


app = create_app()
