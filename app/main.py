from __future__ import annotations

import json
import logging
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse

from app.cleanup import TranscriptCleaner, VocabularyData, build_whisper_prompt, load_vocabulary
from app.config import Settings, get_settings
from app.engine import WhisperEngine

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger(__name__)


def _parse_context_terms(raw: str | None) -> list[str]:
    if not raw or not raw.strip():
        return []
    text = raw.strip()
    if text.startswith("["):
        try:
            parsed = json.loads(text)
            if isinstance(parsed, list):
                return [str(x).strip() for x in parsed if str(x).strip()]
        except json.JSONDecodeError:
            pass
    return [part.strip() for part in text.split(",") if part.strip()]


def _normalize_language(language: str | None, settings: Settings) -> str | None:
    if language is None:
        return settings.default_language_code
    val = language.strip().lower()
    return None if val in ("", "auto", "none") else val


def create_app(
    settings: Settings | None = None,
    engine: WhisperEngine | None = None,
    cleaner: TranscriptCleaner | None = None,
    vocab: VocabularyData | None = None,
) -> FastAPI:
    cfg = settings or get_settings()
    loaded_vocab = vocab or load_vocabulary(cfg.vocabulary_file)
    whisper_engine = engine or WhisperEngine(cfg)
    transcript_cleaner = cleaner or TranscriptCleaner(cfg, loaded_vocab)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.settings = cfg
        app.state.vocab = loaded_vocab
        app.state.engine = whisper_engine
        app.state.cleaner = transcript_cleaner

        logger.info("Hardware detected: %s", whisper_engine.hardware.to_dict())
        logger.info("Selected runtime profile: %s", whisper_engine.profile.to_dict())

        if cfg.load_model_on_startup and not whisper_engine.is_loaded:
            try:
                await whisper_engine.load()
            except Exception:
                # Keep the container alive so /health exposes the exact load error for debugging.
                logger.error("Startup model load failed; /health will report degraded status.")
        yield

    app = FastAPI(
        title="BuildWise Speech-to-Text Service",
        version="0.1.0",
        description=(
            "Local GPU-aware faster-whisper (CTranslate2) transcription service with automatic "
            "VRAM tiering and optional Anthropic API spelling/vocabulary cleanup."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
    )

    async def _run_pipeline(
        request: Request,
        file: UploadFile,
        language: str | None,
        prompt: str | None,
        cleanup: bool | None,
        context_terms: str | None,
    ) -> dict[str, Any]:
        app_cfg: Settings = request.app.state.settings
        app_engine: WhisperEngine = request.app.state.engine
        app_cleaner: TranscriptCleaner = request.app.state.cleaner
        app_vocab: VocabularyData = request.app.state.vocab

        audio_bytes = await file.read()
        if not audio_bytes:
            raise HTTPException(status_code=400, detail="Uploaded audio file is empty.")
        if len(audio_bytes) > app_cfg.max_audio_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"Audio file exceeds limit of {app_cfg.max_audio_mb} MB.",
            )

        terms = _parse_context_terms(context_terms)
        whisper_prompt = build_whisper_prompt(app_vocab, prompt, terms)
        lang_code = _normalize_language(language, app_cfg)

        try:
            asr = await app_engine.transcribe_bytes(
                audio_bytes=audio_bytes,
                filename=file.filename or "audio.webm",
                language=lang_code,
                initial_prompt=whisper_prompt,
            )
        except Exception as exc:
            msg = str(exc)
            if "out of memory" in msg.lower() or "cuda" in msg.lower():
                raise HTTPException(
                    status_code=503,
                    detail=(
                        f"GPU inference error ({msg}). Try setting a smaller WHISPER_MODEL "
                        "(e.g. 'small' or 'base') or WHISPER_DEVICE=cpu."
                    ),
                ) from exc
            raise HTTPException(status_code=500, detail=f"Transcription failed: {msg}") from exc

        cleaned = await app_cleaner.clean(
            asr.text,
            language=asr.language,
            context_terms=terms,
            force_enable=cleanup,
        )

        return {
            "text": cleaned.text,
            "raw_text": asr.text,
            "language": asr.language,
            "language_probability": asr.language_probability,
            "duration": asr.duration_seconds,
            "inference_ms": asr.inference_ms,
            "cleanup_applied": cleaned.applied,
            "cleanup_ms": cleaned.latency_ms,
            "cleanup_model": cleaned.model if cleaned.applied else None,
            "cleanup_skipped_reason": cleaned.skipped_reason,
            "model": asr.model_id,
            "device": asr.device,
            "compute_type": asr.compute_type,
            "segments": [
                {"id": s.id, "start": s.start, "end": s.end, "text": s.text}
                for s in asr.segments
            ],
        }

    @app.get("/health")
    async def health(request: Request) -> dict[str, Any]:
        app_cfg: Settings = request.app.state.settings
        app_engine: WhisperEngine = request.app.state.engine

        if app_engine.load_error:
            status = "degraded"
        elif app_engine.is_loaded:
            status = "ready"
        else:
            status = "idle_lazy_load"

        return {
            "status": status,
            "model_loaded": app_engine.is_loaded,
            "model_load_ms": app_engine.load_ms,
            "load_error": app_engine.load_error,
            "hardware": app_engine.hardware.to_dict(),
            "profile": app_engine.profile.to_dict(),
            "cleanup": {
                "enabled": app_cfg.cleanup_enabled,
                "ready": app_cfg.cleanup_ready,
                "model": app_cfg.cleanup_model,
            },
        }

    @app.get("/vocabulary")
    async def get_vocabulary(request: Request) -> dict[str, Any]:
        app_vocab: VocabularyData = request.app.state.vocab
        return {
            "whisper_prompt_hint": app_vocab.whisper_prompt_hint,
            "terms": list(app_vocab.terms),
        }

    @app.post("/v1/audio/transcriptions")
    async def openai_transcriptions(
        request: Request,
        file: UploadFile = File(...),
        model: str | None = Form(default=None),
        language: str | None = Form(default=None),
        prompt: str | None = Form(default=None),
        response_format: str = Form(default="json"),
        cleanup: bool | None = Form(default=None),
        context_terms: str | None = Form(default=None),
    ):
        """OpenAI-compatible transcription endpoint for drop-in integration."""
        _ = model  # Service uses the hardware-selected (or env-configured) local Whisper model
        result = await _run_pipeline(
            request=request,
            file=file,
            language=language,
            prompt=prompt,
            cleanup=cleanup,
            context_terms=context_terms,
        )

        fmt = response_format.strip().lower()
        if fmt == "text":
            return PlainTextResponse(result["text"])
        if fmt == "verbose_json":
            return result
        return {"text": result["text"]}

    @app.post("/transcribe")
    async def transcribe(
        request: Request,
        file: UploadFile = File(...),
        language: str | None = Form(default=None),
        prompt: str | None = Form(default=None),
        cleanup: bool | None = Form(default=None),
        context_terms: str | None = Form(default=None),
    ) -> dict[str, Any]:
        """Rich JSON transcription endpoint tailored for the BuildWise Ctrl+M voice modal."""
        return await _run_pipeline(
            request=request,
            file=file,
            language=language,
            prompt=prompt,
            cleanup=cleanup,
            context_terms=context_terms,
        )

    return app


app = create_app()
