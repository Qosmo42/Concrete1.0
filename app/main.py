import asyncio
import logging
from contextlib import asynccontextmanager
from time import perf_counter
from uuid import uuid4

from fastapi import Depends, FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from app.adapters.storage import Storage
from app.config import settings
from app.database import engine
from app.dependencies import current_user
from app.exceptions import ClinicError
from app.models import Base
from app.routers import appointments, auth, doctors, drugs, patients, records

log = logging.getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(app):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    for attempt in range(10):
        try:
            await Storage().ensure_bucket()
            break
        except ClinicError:
            if attempt == 9:
                raise
            await asyncio.sleep(1)
    yield
    await engine.dispose()


app = FastAPI(title="Clinic API", version="1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.cors_origin],
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
    expose_headers=["X-Request-ID"],
)


def error(request, status, message):
    return JSONResponse(
        {
            "error": {
                "status": status,
                "message": message,
                "request_id": request.state.request_id,
            }
        },
        status_code=status,
        headers={"WWW-Authenticate": "Bearer"} if status == 401 else None,
    )


@app.middleware("http")
async def request_log(request, call_next):
    request.state.request_id = uuid4().hex
    start = perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        log.exception("request_id=%s", request.state.request_id)
        response = error(request, 500, "Внутренняя ошибка")
    response.headers["X-Request-ID"] = request.state.request_id
    log.info(
        "request_id=%s %s %s %s %.1fms",
        request.state.request_id,
        request.method,
        request.url.path,
        response.status_code,
        (perf_counter() - start) * 1000,
    )
    return response


@app.exception_handler(ClinicError)
async def clinic_error(request, exc):
    return error(request, exc.status, exc.message)


@app.exception_handler(HTTPException)
async def http_error(request, exc):
    return error(request, exc.status_code, exc.detail)


@app.exception_handler(RequestValidationError)
async def validation_error(request, exc):
    details = ", ".join(
        f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors()
    )
    return error(request, 422, details)


app.include_router(auth.router)
for module in (doctors, patients, appointments, records, drugs):
    app.include_router(module.router, dependencies=[Depends(current_user)])
