"""Core Retrieval-Augmented Generation (RAG) pipeline using LangChain and ChromaDB."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
import uuid

import chromadb
from langchain_chroma import Chroma
from langchain_community.document_loaders import PyPDFLoader, TextLoader
from langchain_core.documents import Document
from langchain_core.embeddings import Embeddings
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import ChatPromptTemplate
from langchain_text_splitters import RecursiveCharacterTextSplitter

from app.config import Settings
from app.models import (
    DocumentInfo,
    QuestionResponse,
    SourceReference,
)
from app.providers import (
    active_llm_model_name,
    create_chat_llm,
    create_embeddings,
)


SUPPORTED_EXTENSIONS = {".pdf", ".txt"}

RAG_SYSTEM_PROMPT = """You are a helpful Document Q&A AI assistant.
Answer the user's question using ONLY the retrieved document context below.
Guidelines:
1. Base every claim strictly on the provided context. Do not invent facts or use outside knowledge.
2. Cite relevant sources inline when helpful (for example: [filename, Page 2] or [filename, Chunk 0]).
3. If the provided context does not contain enough information to answer the question, explicitly say so."""

RAG_HUMAN_PROMPT = """Retrieved Document Context:
{context}

User Question:
{question}

Answer:"""


class UnsupportedDocumentError(ValueError):
    """Raised when an uploaded file is not a supported PDF or TXT document."""


class EmptyDocumentError(ValueError):
    """Raised when no readable text can be extracted from an uploaded document."""


class DocumentNotFoundError(LookupError):
    """Raised when a requested document ID does not exist in ChromaDB."""


@dataclass(slots=True)
class IngestResult:
    """Summary returned after loading, chunking, embedding, and storing a document."""

    document_id: str
    filename: str
    file_type: str
    page_count: int
    chunk_count: int


def _distance_to_similarity(distance: float) -> float:
    """Convert Chroma distance (>= 0, smaller is closer) into a bounded [0, 1] score."""
    return round(1.0 / (1.0 + max(float(distance), 0.0)), 4)


def _format_context(docs_with_scores: list[tuple[Document, float]]) -> str:
    """Format retrieved chunks and their metadata into a prompt-ready context block."""
    sections: list[str] = []
    for index, (doc, _score) in enumerate(docs_with_scores, start=1):
        meta = doc.metadata or {}
        filename = meta.get("filename") or meta.get("source") or "unknown"
        chunk_idx = meta.get("chunk_index", 0)
        page = meta.get("page")
        location = f"Page {page}, Chunk {chunk_idx}" if page is not None else f"Chunk {chunk_idx}"
        sections.append(f"[Source {index} | {filename} | {location}]\n{doc.page_content.strip()}")
    return "\n\n---\n\n".join(sections)


class DocumentQAPipeline:
    """End-to-end RAG pipeline orchestrating document ingestion, retrieval, and Q&A."""

    def __init__(
        self,
        settings: Settings,
        embeddings: Embeddings | None = None,
        llm: BaseChatModel | None = None,
        chroma_client: chromadb.ClientAPI | None = None,
    ) -> None:
        self.settings = settings
        self.settings.ensure_directories()
        self._embeddings = embeddings
        self._llm = llm
        self._chroma_client = chroma_client or chromadb.PersistentClient(
            path=str(self.settings.chroma_persist_dir)
        )
        self._prompt = ChatPromptTemplate.from_messages(
            [
                ("system", RAG_SYSTEM_PROMPT),
                ("human", RAG_HUMAN_PROMPT),
            ]
        )

    def _get_embeddings(self) -> Embeddings:
        """Lazily initialize and cache the embedding model."""
        if self._embeddings is None:
            self._embeddings = create_embeddings(self.settings)
        return self._embeddings

    def _get_llm(self) -> BaseChatModel:
        """Lazily initialize and cache the chat LLM."""
        if self._llm is None:
            self._llm = create_chat_llm(self.settings)
        return self._llm

    def _get_collection(self):
        """Return the underlying ChromaDB collection for metadata/count queries."""
        return self._chroma_client.get_or_create_collection(
            name=self.settings.chroma_collection_name
        )

    def _get_vector_store(self) -> Chroma:
        """Return a LangChain Chroma vector store bound to the configured embedding model."""
        return Chroma(
            client=self._chroma_client,
            collection_name=self.settings.chroma_collection_name,
            embedding_function=self._get_embeddings(),
        )

    def load_document(
        self,
        file_path: Path,
        original_filename: str | None = None,
    ) -> list[Document]:
        """Step 2: Extract readable text from a PDF or TXT document via LangChain loaders."""
        suffix = file_path.suffix.lower()
        display_name = original_filename or file_path.name

        if suffix not in SUPPORTED_EXTENSIONS:
            raise UnsupportedDocumentError(
                f"Unsupported file type '{suffix}'. Only .pdf and .txt files are supported."
            )

        if suffix == ".pdf":
            loader = PyPDFLoader(str(file_path))
            docs = loader.load()
        else:
            loader = TextLoader(str(file_path), encoding="utf-8", autodetect_encoding=True)
            docs = loader.load()

        non_empty_docs = [doc for doc in docs if doc.page_content and doc.page_content.strip()]
        if not non_empty_docs:
            raise EmptyDocumentError(
                f"No readable text could be extracted from '{display_name}'."
            )

        file_type = suffix.lstrip(".")
        for doc in non_empty_docs:
            doc.metadata["source"] = display_name
            doc.metadata["filename"] = display_name
            doc.metadata["file_type"] = file_type

        return non_empty_docs

    def split_documents(
        self,
        docs: list[Document],
        *,
        document_id: str,
        filename: str,
        file_type: str,
        stored_filename: str | None = None,
        uploaded_at: str | None = None,
    ) -> list[Document]:
        """Step 3: Split documents into overlapping chunks via RecursiveCharacterTextSplitter."""
        splitter = RecursiveCharacterTextSplitter(
            chunk_size=self.settings.chunk_size,
            chunk_overlap=self.settings.chunk_overlap,
            length_function=len,
            is_separator_regex=False,
        )
        chunks = splitter.split_documents(docs)
        timestamp = uploaded_at or datetime.now(timezone.utc).isoformat()

        enriched_chunks: list[Document] = []
        for idx, chunk in enumerate(chunks):
            if not chunk.page_content or not chunk.page_content.strip():
                continue
            meta = dict(chunk.metadata or {})
            raw_page = meta.get("page")
            page_number = int(raw_page) + 1 if isinstance(raw_page, int) else None

            clean_meta: dict = {
                "document_id": document_id,
                "filename": filename,
                "source": filename,
                "file_type": file_type,
                "chunk_index": len(enriched_chunks),
                "uploaded_at": timestamp,
            }
            if page_number is not None:
                clean_meta["page"] = page_number
            if stored_filename is not None:
                clean_meta["stored_filename"] = stored_filename

            enriched_chunks.append(
                Document(page_content=chunk.page_content, metadata=clean_meta)
            )

        if not enriched_chunks:
            raise EmptyDocumentError(
                f"Document '{filename}' produced zero non-empty text chunks."
            )

        return enriched_chunks

    def ingest_file(
        self,
        file_path: Path,
        *,
        original_filename: str | None = None,
        document_id: str | None = None,
    ) -> IngestResult:
        """Steps 2-5: Load file, split into chunks, generate embeddings, and store in ChromaDB."""
        display_name = original_filename or file_path.name
        doc_id = document_id or uuid.uuid4().hex[:12]

        loaded_docs = self.load_document(file_path, original_filename=display_name)
        file_type = loaded_docs[0].metadata["file_type"]
        page_count = len(loaded_docs)

        chunks = self.split_documents(
            loaded_docs,
            document_id=doc_id,
            filename=display_name,
            file_type=file_type,
            stored_filename=file_path.name,
        )

        vector_store = self._get_vector_store()
        chunk_ids = [f"{doc_id}_chunk_{i}" for i in range(len(chunks))]
        vector_store.add_documents(chunks, ids=chunk_ids)

        return IngestResult(
            document_id=doc_id,
            filename=display_name,
            file_type=file_type,
            page_count=page_count,
            chunk_count=len(chunks),
        )

    def retrieve(
        self,
        question: str,
        *,
        top_k: int | None = None,
        document_id: str | None = None,
    ) -> list[tuple[Document, float]]:
        """Steps 6-7: Embed the user question and run similarity search in ChromaDB."""
        cleaned_question = question.strip()
        if not cleaned_question:
            raise ValueError("Question must not be empty.")

        collection = self._get_collection()
        chroma_filter = {"document_id": document_id} if document_id else None

        if chroma_filter:
            matching = collection.get(where=chroma_filter, include=[])
            available_count = len(matching.get("ids", []))
        else:
            available_count = collection.count()

        if available_count == 0:
            return []

        k = min(top_k or self.settings.top_k, available_count)
        vector_store = self._get_vector_store()
        raw_results = vector_store.similarity_search_with_score(
            cleaned_question,
            k=k,
            filter=chroma_filter,
        )
        return [
            (doc, _distance_to_similarity(distance))
            for doc, distance in raw_results
        ]

    def answer_question(
        self,
        question: str,
        *,
        top_k: int | None = None,
        document_id: str | None = None,
    ) -> QuestionResponse:
        """Steps 6-9: Retrieve relevant chunks and generate a grounded LLM answer with sources."""
        cleaned_question = question.strip()
        docs_with_scores = self.retrieve(
            cleaned_question,
            top_k=top_k,
            document_id=document_id,
        )

        llm_model = active_llm_model_name(self.settings)

        if not docs_with_scores:
            if document_id:
                empty_message = (
                    f"No indexed content was found for document '{document_id}'. "
                    "Verify the document ID or upload a document first."
                )
            else:
                empty_message = (
                    "No documents have been uploaded yet. "
                    "Please upload a PDF or TXT file before asking a question."
                )
            return QuestionResponse(
                question=cleaned_question,
                answer=empty_message,
                sources=[],
                llm_provider=self.settings.llm_provider,
                llm_model=llm_model,
                embedding_provider=self.settings.embedding_provider,
                retrieved_chunks=0,
            )

        context_text = _format_context(docs_with_scores)
        chain = self._prompt | self._get_llm() | StrOutputParser()
        answer_text = chain.invoke({"context": context_text, "question": cleaned_question})

        sources = [
            SourceReference(
                document_id=str(doc.metadata.get("document_id", "")),
                filename=str(doc.metadata.get("filename", doc.metadata.get("source", "unknown"))),
                file_type=str(doc.metadata.get("file_type", "unknown")),
                page=doc.metadata.get("page"),
                chunk_index=int(doc.metadata.get("chunk_index", 0)),
                score=score,
                excerpt=doc.page_content.strip()[:500],
            )
            for doc, score in docs_with_scores
        ]

        return QuestionResponse(
            question=cleaned_question,
            answer=answer_text.strip(),
            sources=sources,
            llm_provider=self.settings.llm_provider,
            llm_model=llm_model,
            embedding_provider=self.settings.embedding_provider,
            retrieved_chunks=len(sources),
        )

    def list_documents(self) -> list[DocumentInfo]:
        """Return metadata summaries for all documents currently stored in ChromaDB."""
        collection = self._get_collection()
        if collection.count() == 0:
            return []

        records = collection.get(include=["metadatas"])
        grouped: dict[str, dict] = {}
        for meta in records.get("metadatas") or []:
            if not meta:
                continue
            doc_id = str(meta.get("document_id", "unknown"))
            entry = grouped.get(doc_id)
            if entry is None:
                grouped[doc_id] = {
                    "document_id": doc_id,
                    "filename": str(meta.get("filename", meta.get("source", "unknown"))),
                    "file_type": str(meta.get("file_type", "unknown")),
                    "chunk_count": 1,
                    "uploaded_at": str(meta.get("uploaded_at", "")),
                }
            else:
                entry["chunk_count"] += 1

        documents = [DocumentInfo(**item) for item in grouped.values()]
        documents.sort(key=lambda doc: doc.uploaded_at, reverse=True)
        return documents

    def delete_document(self, document_id: str) -> int:
        """Delete all ChromaDB chunks and the stored upload file for a document ID."""
        collection = self._get_collection()
        existing = collection.get(where={"document_id": document_id}, include=["metadatas"])
        ids = existing.get("ids") or []
        if not ids:
            raise DocumentNotFoundError(f"Document '{document_id}' was not found.")

        stored_filenames = {
            meta.get("stored_filename")
            for meta in (existing.get("metadatas") or [])
            if meta and meta.get("stored_filename")
        }

        collection.delete(ids=ids)

        for stored_name in stored_filenames:
            candidate = (self.settings.upload_dir / str(stored_name)).resolve()
            upload_root = self.settings.upload_dir.resolve()
            if upload_root in candidate.parents and candidate.is_file():
                candidate.unlink()

        return len(ids)

    def get_stats(self) -> tuple[int, int]:
        """Return (total_documents, total_chunks) currently stored in ChromaDB."""
        docs = self.list_documents()
        total_chunks = sum(doc.chunk_count for doc in docs)
        return len(docs), total_chunks
