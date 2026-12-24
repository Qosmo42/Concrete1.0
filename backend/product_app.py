"""The Deciplain web application: the local orchestrator API and the interface, nothing else.

`app` is what the product server runs. The private benchmark web application (`backend/app.py`, present only in the
owner's source tree) adds its archive routes to its own app and then calls `install_product_routes` on it, so both
serve the same product; the public product never imports any benchmark module.
"""

from __future__ import annotations

import os

from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from backend.orchestrator_api import create_orchestrator_router

frontend_dist = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "frontend", "dist"))

LOCAL_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:8000", "http://127.0.0.1:8000"]


class _SpaStaticFiles(StaticFiles):
    """StaticFiles mount at `/` that never swallows unmatched `/api/*` requests with a misleading 405."""

    async def __call__(self, scope, receive, send):
        if scope.get("type") == "http" and str(scope.get("path") or "").startswith("/api/"):
            resp = JSONResponse(
                status_code=404,
                content={
                    "detail": (
                        f"API_ENDPOINT_NOT_FOUND: {scope.get('method', '')} {scope.get('path', '')} "
                        "is not registered on this server instance."
                    )
                },
            )
            await resp(scope, receive, send)
            return
        await super().__call__(scope, receive, send)

    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        # index.html names the current hashed bundle. Without an explicit rule the browser may keep
        # reusing its copy and show an older build, so everything except hashed assets revalidates.
        if not path.startswith("assets" + os.sep):
            response.headers["Cache-Control"] = "no-cache"
        return response


def install_product_routes(app: FastAPI) -> FastAPI:
    """Adds the product routes and the interface to `app`. Call it last: the interface is mounted at `/`."""

    @app.get("/favicon.ico", include_in_schema=False)
    def favicon():
        return Response(status_code=204)

    @app.get("/api/health")
    def get_health():
        return {"status": "ok", "service": "Deciplain"}

    app.include_router(create_orchestrator_router())
    if os.path.exists(frontend_dist):
        app.mount("/", _SpaStaticFiles(directory=frontend_dist, html=True), name="static")
    return app


def create_product_app() -> FastAPI:
    app = FastAPI(title="Deciplain", description="Local orchestrator API and interface", version="1.0.0")
    app.add_middleware(CORSMiddleware, allow_origins=LOCAL_ORIGINS, allow_credentials=True,
                       allow_methods=["GET", "POST", "DELETE"], allow_headers=["Content-Type", "X-Orchestrator-CSRF", "Last-Event-ID"])
    return install_product_routes(app)


app = create_product_app()
