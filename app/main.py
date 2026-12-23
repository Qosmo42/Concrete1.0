"""FastAPI entry point, local demo or hybrid configured via environment."""
import os, secrets, re
from pathlib import Path
from fastapi import FastAPI, Request, UploadFile, File, HTTPException
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from typing import Literal
from starlette.concurrency import run_in_threadpool
from .ingest import IngestError, MAX_FILE_BYTES
from .providers import ModelGateway, QdrantIndex, ProviderError
from .store import Store
from .agent import run_agent
from .service import ingest_document

ROOT=Path(__file__).parent
COOKIE="documind_workspace"
class ChatRequest(BaseModel):
    question: str=Field(min_length=1,max_length=2000)
    document_ids: list[str]|None=Field(default=None,max_length=30)
    provider: Literal["offline","ollama","gemini"]="offline"
    strategy: Literal["agentic","traditional"]="agentic"
    cloud_consent: bool=False

def create_app(db_path=None,gateway=None,remote=None):
    app=FastAPI(title="DocuMind AI",version="2.0.0",docs_url=None,redoc_url=None)
    store=Store(db_path or os.getenv("DOCUMIND_DB","data/documind.sqlite"))
    gateway=gateway or ModelGateway(); remote=remote or QdrantIndex()
    app.state.store=store
    app.mount("/static",StaticFiles(directory=ROOT/"static"),name="static")
    @app.middleware("http")
    async def workspace(request:Request,call_next):
        origin=request.headers.get("origin")
        if request.method in {"POST","PUT","PATCH","DELETE"} and origin:
            allowed={f"{request.url.scheme}://{request.url.netloc}"}
            configured=os.getenv("PUBLIC_ORIGIN")
            if configured: allowed.add(configured.rstrip("/"))
            if origin not in allowed: return JSONResponse({"detail":"Cross-origin request rejected."},status_code=403)
        # Reject very large requests before multipart parsing, including normal browser uploads.
        if request.method=="POST" and request.url.path=="/api/documents":
            try: length=int(request.headers.get("content-length","0"))
            except ValueError: return JSONResponse({"detail":"Invalid Content-Length."},status_code=400)
            if length>MAX_FILE_BYTES+1024*1024: return JSONResponse({"detail":"File exceeds 20 MB."},status_code=413)
        ws=request.cookies.get(COOKIE,"")
        new=not re.fullmatch(r"[A-Za-z0-9_-]{43}",ws)
        if new: ws=secrets.token_urlsafe(32)
        request.state.workspace=ws
        response=await call_next(request)
        if new: response.set_cookie(COOKIE,ws,httponly=True,samesite="strict",secure=os.getenv("COOKIE_SECURE","0")=="1",max_age=30*86400)
        response.headers["X-Content-Type-Options"]="nosniff"
        response.headers["Referrer-Policy"]="no-referrer"
        response.headers["X-Frame-Options"]="DENY"
        response.headers["Content-Security-Policy"]="default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'"
        if request.url.path.startswith("/api/"): response.headers["Cache-Control"]="no-store"
        return response
    @app.get("/",include_in_schema=False)
    def home(): return FileResponse(ROOT/"static"/"index.html")
    @app.get("/api/health")
    def health(): return {"status":"ok","providers":gateway.modes(),"embedding":gateway.embed_id,"qdrant_configured":bool(remote.url),"max_file_mb":20}
    @app.get("/api/documents")
    def documents(request:Request): return {"documents":store.list(request.state.workspace)}
    @app.post("/api/documents")
    async def upload(request:Request,file:UploadFile=File(...)):
        name=Path((file.filename or "document").replace("\\","/")).name[:180]
        try:
            raw=await file.read(MAX_FILE_BYTES+1)
            if len(raw)>MAX_FILE_BYTES: raise HTTPException(413,"File exceeds 20 MB.")
            return await run_in_threadpool(ingest_document,store,gateway,remote,request.state.workspace,name,raw)
        except IngestError as e: raise HTTPException(400,str(e)) from e
        except ProviderError as e: raise HTTPException(503,str(e)) from e
        except ValueError as e: raise HTTPException(400,str(e)) from e
        finally: await file.close()
    @app.get("/api/documents/{document_id}/sources")
    def sources(request:Request,document_id:str,offset:int=0,limit:int=100):
        ws=request.state.workspace
        if not store.get(ws,document_id): raise HTTPException(404,"Document not found.")
        rows=store.rows(ws,[document_id]); offset=max(0,offset); limit=min(100,max(1,limit))
        return {"chunks":[{k:r[k] for k in ("id","location","text","seq")} for r in rows[offset:offset+limit]],"total":len(rows)}
    @app.delete("/api/documents/{document_id}")
    def delete(request:Request,document_id:str):
        ws=request.state.workspace; doc=store.get(ws,document_id)
        if not doc: raise HTTPException(404,"Document not found.")
        remote_deleted=remote.delete(ws,document_id,doc["embed_id"],doc["dim"])
        store.delete(ws,document_id); store.clear_chat(ws)
        return {"deleted":True,"remote_deleted":remote_deleted}
    @app.post("/api/chat")
    def chat(request:Request,body:ChatRequest):
        ws=request.state.workspace; q=body.question.strip()
        if not q: raise HTTPException(400,"Enter a question.")
        if body.provider=="gemini" and not body.cloud_consent: raise HTTPException(400,"Cloud generation requires explicit consent to send the question, selected document names and excerpts.")
        if not gateway.available(body.provider): raise HTTPException(503,"Provider not configured. Select offline or configure the server.")
        owned={d["id"] for d in store.list(ws)}
        if body.document_ids is not None and not set(body.document_ids)<=owned: raise HTTPException(404,"Selected document not found.")
        return run_agent(store,gateway,remote,ws,q,body.document_ids,body.provider,body.strategy)
    @app.delete("/api/chat")
    def clear_chat(request:Request):
        store.clear_chat(request.state.workspace); return {"cleared":True}
    return app
app=create_app()
