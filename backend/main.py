"""MYRIAD APIXTRACT — FastAPI application.

Serves the JSON API under ``/api`` and, when ``frontend/dist`` has been built,
the single-page frontend for every other route.
"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from backend import __version__
from backend.api import builder, collections, explorer, generate, imports, system
from backend.core import config
from backend.core.database import init_db
from backend.core.errors import ApiXtractError, NotFoundError

logger = logging.getLogger("apixtract")


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(
    title=f"{config.APP_NAME} API",
    version=__version__,
    description=f"{config.TAGLINE} — API intelligence and reverse-engineering workspace.",
    lifespan=lifespan,
    docs_url="/api/docs",
    redoc_url=None,
    openapi_url="/api/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.cors_origins(),
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(ApiXtractError)
async def _apixtract_error_handler(_: Request, exc: ApiXtractError) -> JSONResponse:
    payload: dict = {"error": {"code": exc.code, "message": exc.message}}
    if exc.details is not None:
        payload["error"]["details"] = exc.details
    return JSONResponse(status_code=exc.status_code, content=payload)


@app.exception_handler(RequestValidationError)
async def _validation_error_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
    problems = []
    for err in exc.errors()[:10]:
        location = ".".join(str(part) for part in err.get("loc", []) if part not in ("body", "query", "path"))
        problems.append({"field": location or "request", "message": str(err.get("msg", "Invalid value"))})
    message = "; ".join(f"{item['field']}: {item['message']}" for item in problems) or "Invalid request."
    return JSONResponse(
        status_code=422,
        content={"error": {"code": "validation_error", "message": message, "details": problems}},
    )


for _router in (
    system.router,
    imports.router,
    explorer.router,
    builder.router,
    collections.router,
    generate.router,
):
    app.include_router(_router, prefix="/api")


def _mount_frontend() -> None:
    dist = config.frontend_dist()
    if not dist.is_dir() or not (dist / "index.html").is_file():
        return

    assets = dist / "assets"
    if assets.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets)), name="assets")

    dist_resolved = dist.resolve()

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_frontend(full_path: str) -> FileResponse:
        if full_path == "api" or full_path.startswith("api/"):
            raise NotFoundError(f"Unknown API route '/{full_path}'.")
        if full_path:
            candidate = (dist_resolved / full_path).resolve()
            if dist_resolved in candidate.parents and candidate.is_file():
                return FileResponse(candidate)
        return FileResponse(dist_resolved / "index.html")


_mount_frontend()


if not config.frontend_dist().is_dir():

    @app.get("/", include_in_schema=False)
    def frontend_not_built() -> JSONResponse:
        return JSONResponse(
            {
                "name": config.APP_NAME,
                "version": __version__,
                "message": "The frontend has not been built yet. Run `npm --prefix frontend run build`, "
                "or start the Vite dev server with `npm --prefix frontend run dev` and open http://localhost:5173.",
                "api_docs": "/api/docs",
            }
        )
