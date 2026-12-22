from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.schemas import ChatRequest, ChatResponse
from app.services.gemini import GeminiServiceError, generate_reply
from app.services.magnitude import MagnitudeConnectorError, fetch_data


settings = get_settings()
app = FastAPI(title="Speed Chatbot API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


@app.get("/api/health")
async def health() -> dict[str, bool | str]:
    return {
        "status": "ok",
        "gemini_configured": bool(settings.gemini_api_key),
        "magnitude_configured": settings.magnitude_configured,
    }


@app.post("/api/data/connection/test")
async def test_data_connection() -> dict[str, bool]:
    if not settings.magnitude_configured:
        raise HTTPException(
            status_code=503,
            detail="Magnitude is not configured. Add MAGNITUDE_BASE_URL to backend/.env.",
        )
    try:
        await fetch_data("connection test", settings)
    except MagnitudeConnectorError as error:
        raise HTTPException(
            status_code=502,
            detail="Magnitude connection failed. Check the configured endpoint and API token.",
        ) from error
    return {"connected": True}


@app.post("/api/chat", response_model=ChatResponse)
async def chat(request: ChatRequest) -> ChatResponse:
    try:
        reply, used_data_connector = await generate_reply(request.messages, settings)
    except GeminiServiceError as error:
        status_code = 503 if "not configured" in str(error).lower() else 502
        raise HTTPException(status_code=status_code, detail=str(error)) from error
    return ChatResponse(reply=reply, used_data_connector=used_data_connector)
