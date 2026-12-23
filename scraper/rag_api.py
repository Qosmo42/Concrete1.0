"""
rag_api.py — FastAPI service utama NongkrongCek
Menggantikan Express.js layer sepenuhnya.
Fitur: rate limiting, in-memory cache, stats, health check, logging.
"""

import os
import sys
import time
import hashlib
import logging
from datetime import datetime, timezone
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from dotenv import load_dotenv
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
from cachetools import TTLCache

# ─── Path & Env Setup ──────────────────────────────────────────────────────────
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.append(BASE_DIR)
ENV_PATH = os.path.join(BASE_DIR, '.env')
load_dotenv(dotenv_path=ENV_PATH)

from scraper.rag_chain import rag_engine, vectorstore
from scraper.slang_dict import normalize_query

# ─── Config ────────────────────────────────────────────────────────────────────
RATE_LIMIT_MAX    = os.getenv("RATE_LIMIT_MAX", "20")           # per menit per IP
CACHE_TTL_SECONDS = int(os.getenv("CACHE_TTL_SECONDS", "3600")) # 1 jam default
CACHE_MAXSIZE     = int(os.getenv("CACHE_MAXSIZE", "256"))      # max 256 entri
LLM_PROVIDER      = os.getenv("LLM_PROVIDER", "openai")

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
log = logging.getLogger("nongkronkcek")

# ─── In-Memory Cache (cachetools TTLCache) ────────────────────────────────────
_query_cache: TTLCache = TTLCache(maxsize=CACHE_MAXSIZE, ttl=CACHE_TTL_SECONDS)

# Stats counter sederhana (in-memory, reset saat restart)
_stats = {
    "total_requests": 0,
    "cache_hits": 0,
    "cache_misses": 0,
    "errors": 0,
    "started_at": datetime.now(timezone.utc).isoformat(),
}


def _cache_key(query: str) -> str:
    """SHA256 hash dari query (lowercase+strip) sebagai cache key."""
    return hashlib.sha256(query.strip().lower().encode()).hexdigest()[:16]


# ─── Rate Limiter ──────────────────────────────────────────────────────────────
limiter = Limiter(key_func=get_remote_address)


# ─── App Init ─────────────────────────────────────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    log.info(f"✓ NongkrongCek RAG API siap | LLM: {LLM_PROVIDER} | Cache TTL: {CACHE_TTL_SECONDS}s")
    yield
    log.info("✗ NongkrongCek RAG API berhenti.")

app = FastAPI(
    title="NongkrongCek RAG API",
    version="2.0.0",
    description="FastAPI service tunggal — menggantikan Express.js layer.",
    lifespan=lifespan,
)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


# ─── Schema ───────────────────────────────────────────────────────────────────
class QueryRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=500, description="Pertanyaan pengguna")
    session_id: str = Field(default="default_session", max_length=100, description="ID sesi untuk history chat")
    platform: Optional[str] = Field(default="web", description="Platform asal: web / telegram / whatsapp")

class QueryResponse(BaseModel):
    answer: str
    sources: list[str]
    response_time_ms: int
    cache_hit: bool


# ─── Internal: Jalankan RAG ───────────────────────────────────────────────────
async def _run_rag(query: str, session_id: str) -> dict:
    normalized = normalize_query(query)
    if normalized != query:
        log.info(f"[SLANG] '{query}' → '{normalized}'")

    try:
        response = rag_engine.invoke(
            {"input": normalized},
            config={"configurable": {"session_id": session_id}}
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"RAG engine error: {str(e)}")

    sources = []
    if "context" in response:
        for doc in response["context"]:
            src = doc.metadata.get("source", "")
            if src and src not in sources:
                sources.append(src)

    return {
        "answer": response.get("answer", "Maaf, tidak bisa menemukan jawaban."),
        "sources": sources,
    }


# ─── ENDPOINT: POST /query (endpoint asli) ────────────────────────────────────
@app.post("/query", response_model=QueryResponse)
@limiter.limit(f"{RATE_LIMIT_MAX}/minute")
async def query_rag(request: Request, body: QueryRequest):
    """Endpoint utama RAG — dipanggil langsung oleh n8n."""
    return await _handle_query(body)


# ─── ENDPOINT: POST /api/query (kompatibilitas lama) ──────────────────────────
@app.post("/api/query", response_model=QueryResponse)
@limiter.limit(f"{RATE_LIMIT_MAX}/minute")
async def query_rag_compat(request: Request, body: QueryRequest):
    """Alias /api/query untuk kompatibilitas mundur (jika ada klien lama)."""
    return await _handle_query(body)


async def _handle_query(body: QueryRequest) -> QueryResponse:
    _stats["total_requests"] += 1
    start = time.time()
    cache_key = _cache_key(body.query)

    # Cek cache
    if cache_key in _query_cache:
        cached = _query_cache[cache_key]
        _stats["cache_hits"] += 1
        log.info(f"[CACHE HIT] '{body.query[:60]}' | saved ~{cached['response_time_ms']}ms")
        return QueryResponse(**cached, cache_hit=True)

    _stats["cache_misses"] += 1
    try:
        result = await _run_rag(body.query, body.session_id)
    except HTTPException:
        _stats["errors"] += 1
        raise

    response_time_ms = int((time.time() - start) * 1000)
    payload = {
        "answer": result["answer"],
        "sources": result["sources"],
        "response_time_ms": response_time_ms,
    }

    # Simpan ke cache
    _query_cache[cache_key] = payload
    log.info(f"[QUERY] '{body.query[:60]}' | {response_time_ms}ms | platform={body.platform}")

    return QueryResponse(**payload, cache_hit=False)


# ─── ENDPOINT: GET /health ────────────────────────────────────────────────────
@app.get("/health")
@app.get("/api/health")
async def health_check():
    """Cek status koneksi RAG engine dan komponen lainnya."""
    try:
        vectorstore.get()
        db_status = "connected"
    except Exception:
        db_status = "error"

    return {
        "status": "ok",
        "llm_provider": LLM_PROVIDER,
        "db": db_status,
        "cache_size": len(_query_cache),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


# ─── ENDPOINT: GET /api/stats ─────────────────────────────────────────────────
@app.get("/api/stats")
async def get_stats(request: Request):
    """Statistik penggunaan API (in-memory, reset saat restart)."""
    client_ip = request.client.host if request.client else ""
    allowed = client_ip in ("127.0.0.1", "::1", "")
    if not allowed:
        raise HTTPException(status_code=403, detail="Akses stats hanya dari localhost.")

    hit_rate = (
        round(_stats["cache_hits"] / _stats["total_requests"] * 100, 1)
        if _stats["total_requests"] > 0 else 0
    )
    return {
        **_stats,
        "cache": {
            "size": len(_query_cache),
            "maxsize": CACHE_MAXSIZE,
            "ttl_seconds": CACHE_TTL_SECONDS,
            "hit_rate_pct": hit_rate,
        }
    }


# ─── Fallback 404 ─────────────────────────────────────────────────────────────
@app.api_route("/{path_name:path}", methods=["GET", "POST", "PUT", "DELETE"])
async def catch_all(path_name: str):
    raise HTTPException(status_code=404, detail=f"Endpoint /{path_name} tidak ditemukan.")
