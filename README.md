# Document Q&A AI Agent (RAG)

A Retrieval-Augmented Generation (RAG) application built with **Python**, **FastAPI**, **LangChain**, and **ChromaDB** that allows users to upload `.pdf` and `.txt` documents, index semantic vector embeddings, and ask grounded questions with source citations.

## Project Workflow & Architecture

```
1. Document Upload       ──► FastAPI (/api/documents/upload) accepts .pdf / .txt
2. Document Loading      ──► LangChain PyPDFLoader / TextLoader extracts readable text
3. Text Chunking         ──► RecursiveCharacterTextSplitter splits text into chunks
4. Embedding Generation  ──► Embedding model converts each chunk into a vector
5. Vector Storage        ──► ChromaDB persists vectors, chunks, and metadata
6. Question Processing   ──► FastAPI (/api/ask) embeds the user question
7. Similarity Search     ──► ChromaDB retrieves top-K most relevant chunks
8. LLM Generation        ──► LangChain prompt + LLM API synthesize a grounded answer
9. Final Answer          ──► Response includes natural-language answer + source references
```

## Project Structure

```text
.
├── app/
│   ├── __init__.py
│   ├── config.py           # Environment-based settings (Pydantic BaseSettings)
│   ├── models.py           # Request & response schemas
│   ├── providers.py        # Configurable LLM & embedding factories (OpenAI, Gemini, Ollama, HuggingFace)
│   ├── rag_pipeline.py     # End-to-end LangChain + ChromaDB RAG pipeline
│   └── main.py             # FastAPI backend APIs & static web UI hosting
├── static/
│   ├── index.html          # Built-in web UI for uploading & querying documents
│   ├── styles.css
│   └── app.js
├── tests/
│   ├── conftest.py
│   ├── test_rag_pipeline.py
│   └── test_api.py
├── data/
│   ├── uploads/            # Uploaded documents
│   └── chroma_db/          # Persistent ChromaDB storage
├── .env.example
├── requirements.txt
└── README.md
```

## Setup & Installation

1. **Create and activate a virtual environment** (already created in `.venv` if set up):
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   ```

2. **Install dependencies**:
   ```powershell
   pip install -r requirements.txt
   ```

3. **Configure environment variables**:
   ```powershell
   Copy-Item .env.example .env
   ```
   Edit `.env` and add your API key (default is OpenAI):
   ```env
   LLM_PROVIDER=openai
   EMBEDDING_PROVIDER=openai
   OPENAI_API_KEY=your_real_openai_api_key
   ```
   You can also switch `LLM_PROVIDER` / `EMBEDDING_PROVIDER` in `.env` to `gemini`, `ollama`, or `huggingface` (see `.env.example`).

4. **Run the FastAPI server**:
   ```powershell
   uvicorn app.main:app --reload
   ```
   - Web UI: `http://127.0.0.1:8000/`
   - Interactive Swagger API Docs: `http://127.0.0.1:8000/docs`

## API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/` | Serves the built-in Document Q&A web UI |
| `GET` | `/api/health` | Service status, active providers, and ChromaDB counts |
| `POST` | `/api/documents/upload` | Upload and index a `.pdf` or `.txt` file |
| `GET` | `/api/documents` | List all indexed documents and chunk counts |
| `DELETE` | `/api/documents/{document_id}` | Delete a document from ChromaDB and disk |
| `POST` | `/api/ask` | Ask a question and get an answer with source citations |

## Running Tests

```powershell
pytest -v
```
