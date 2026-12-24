"""Pydantic schemas for the Document Q&A FastAPI endpoints."""

from pydantic import BaseModel, Field


class UploadResponse(BaseModel):
    """Response returned after uploading and indexing a document."""

    document_id: str
    filename: str
    file_type: str
    file_size_bytes: int
    page_count: int
    chunk_count: int
    message: str


class DocumentInfo(BaseModel):
    """Metadata summary for an indexed document in ChromaDB."""

    document_id: str
    filename: str
    file_type: str
    chunk_count: int
    uploaded_at: str


class DocumentListResponse(BaseModel):
    """List of all indexed documents and aggregate chunk counts."""

    documents: list[DocumentInfo]
    total_documents: int
    total_chunks: int


class DeleteDocumentResponse(BaseModel):
    """Response returned after removing a document from ChromaDB and disk."""

    document_id: str
    deleted_chunks: int
    message: str


class QuestionRequest(BaseModel):
    """Payload for asking a question against uploaded documents."""

    question: str = Field(..., min_length=1, max_length=4000)
    top_k: int | None = Field(default=None, ge=1, le=20)
    document_id: str | None = Field(
        default=None,
        description="Optional document ID to restrict retrieval to a single file.",
    )


class SourceReference(BaseModel):
    """Citation metadata for a retrieved document chunk."""

    document_id: str
    filename: str
    file_type: str
    page: int | None = None
    chunk_index: int
    score: float | None = None
    excerpt: str


class QuestionResponse(BaseModel):
    """Generated answer paired with retrieved source references."""

    question: str
    answer: str
    sources: list[SourceReference]
    llm_provider: str
    llm_model: str
    embedding_provider: str
    retrieved_chunks: int


class HealthResponse(BaseModel):
    """Service health and configuration summary."""

    status: str
    llm_provider: str
    llm_model: str
    embedding_provider: str
    embedding_model: str
    total_documents: int
    total_chunks: int
