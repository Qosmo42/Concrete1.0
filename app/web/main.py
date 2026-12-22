"""FastAPI app factory: CIDR allow-list, passcode gate, template helper, routers."""
from __future__ import annotations

import ipaddress
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, PlainTextResponse, RedirectResponse, Response
from fastapi.templating import Jinja2Templates

from .. import models as m
from ..config import Settings
from ..masking import mask
from ..notify import Notifier
from . import auth

TEMPLATES = Path(__file__).parent / "templates"
OPEN_PATHS = {"/login", "/healthz"}
STATUS_LABEL = {m.QUEUED: "Waiting to start", m.RUNNING: "Working…", m.WAITING_APPROVAL: "Needs your approval",
                m.WAITING_HUMAN: "Needs you", m.DONE: "Done", m.FAILED: "Something went wrong", m.CANCELLED: "Cancelled"}


def render(request: Request, name: str, status_code: int = 200, **ctx) -> HTMLResponse:
    templates: Jinja2Templates = request.app.state.templates
    ctx.update(settings=request.app.state.settings, mask=mask, now=m.utcnow(), STATUS_LABEL=STATUS_LABEL, m=m)
    return templates.TemplateResponse(request, name, ctx, status_code=status_code)


def create_app(settings: Settings, engine, notifier: Notifier) -> FastAPI:
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    app.state.settings, app.state.engine, app.state.notifier = settings, engine, notifier
    app.state.templates = Jinja2Templates(directory=str(TEMPLATES))
    nets = [ipaddress.ip_network(c) for c in settings.allowed_cidrs]

    @app.middleware("http")
    async def gate(request: Request, call_next):
        host = request.client.host if request.client else ""
        try:
            allowed = any(ipaddress.ip_address(host) in n for n in nets)
        except ValueError:
            allowed = False
        if not allowed:
            return Response(status_code=404)
        if request.url.path not in OPEN_PATHS and not auth.is_authed(request):
            return RedirectResponse("/login", status_code=303)
        return await call_next(request)

    @app.get("/healthz", response_class=PlainTextResponse)
    def healthz():
        return "ok"

    app.include_router(auth.router)
    from . import routes_approvals, routes_settings, routes_tasks  # imported here: route modules use render() from this module
    app.include_router(routes_tasks.router)
    app.include_router(routes_approvals.router)
    app.include_router(routes_settings.router)

    return app
