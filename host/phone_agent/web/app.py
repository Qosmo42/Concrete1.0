"""Loopback Mission Control: one lifespan, one phone, many passive subscribers."""

import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, Query, Request, WebSocket
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import Field, ValidationError
from starlette.middleware.trustedhost import TrustedHostMiddleware

from ..agent.safety import UnsafeAction
from ..agent.tools import Args, Name
from ..daemon.arbiter import LeaseUnavailable
from ..daemon.errors import DeviceOffline
from ..daemon.runtime import PhoneAgentRuntime
from ..device.protocol import PortalRpcError
from .controls import device_routes
from .memory import memory_routes

STATIC = Path(__file__).with_name("static")


class Mission(Args):
    goal: Name
    source: Literal["web", "mcp", "cli"] = "web"
    max_steps: int | None = Field(default=None, ge=1)


class Edit(Args):
    edited_text: str | None = None


class Watch(Args):
    enabled: bool


class Takeover(Args):
    active: bool


def same_origin(headers) -> bool:
    origin = headers.get("origin")
    return origin is None or origin == "http://" + headers["host"]


async def stream_events(ws: WebSocket, runtime: PhoneAgentRuntime):
    if not same_origin(ws.headers):
        await ws.close(code=1008)
        return
    await ws.accept()
    with runtime.bus.subscribe() as queue:
        await ws.send_json({"type": "status", "data": runtime.status()})
        if runtime.bus.latest_viewport is not None:
            await ws.send_json(
                {"type": "viewport", "data": runtime.bus.latest_viewport}
            )

        async def send():
            while True:
                await ws.send_json(await queue.get())

        async def listen():
            while (await ws.receive())["type"] != "websocket.disconnect":
                await ws.close(code=1008)
                return

        tasks = (asyncio.create_task(send()), asyncio.create_task(listen()))
        try:
            await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        finally:
            for task in tasks:
                task.cancel()
            await asyncio.wait(tasks)
            for task in tasks:
                if not task.cancelled():
                    task.result()


def create_app(runtime: PhoneAgentRuntime) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        try:
            await runtime.start()
            yield
        finally:
            await runtime.close()

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None)
    app.state.runtime = runtime
    app.add_middleware(
        TrustedHostMiddleware,
        allowed_hosts=[
            "localhost",
            "127.0.0.1",
            "testserver",
            runtime.settings.daemon_host,
        ],
    )

    @app.middleware("http")
    async def local_control(request: Request, call_next):
        if not same_origin(request.headers):
            return JSONResponse({"detail": "Cross-origin requests denied"}, 403)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Frame-Options"] = "DENY"
        return response

    @app.exception_handler(KeyError)
    async def missing(request, exc):
        return JSONResponse({"detail": "Record not found"}, 404)

    @app.exception_handler(LeaseUnavailable)
    @app.exception_handler(ValueError)
    async def conflict(request, exc):
        if isinstance(exc, ValidationError):
            return JSONResponse({"detail": str(exc)}, 422)
        return JSONResponse({"detail": str(exc)}, 409)

    @app.exception_handler(UnsafeAction)
    async def blocked(request, exc):
        return JSONResponse({"detail": str(exc), "kind": exc.verdict.kind}, 403)

    @app.exception_handler(PortalRpcError)
    async def portal_failure(request, exc):
        return JSONResponse({"detail": exc.message, "code": exc.code}, 502)

    @app.exception_handler(DeviceOffline)
    @app.exception_handler(OSError)
    async def offline(request, exc):
        return JSONResponse({"detail": str(exc)}, 503)

    app.include_router(device_routes(runtime))
    app.include_router(memory_routes(runtime.store))
    app.mount("/static", StaticFiles(directory=STATIC), name="static")

    @app.get("/")
    async def index():
        return FileResponse(STATIC / "index.html")

    @app.get("/api/status")
    async def status():
        if runtime.connected:
            ping = await runtime.require_phone().ping()
            if runtime.connected:
                runtime.ping = ping
        return runtime.status()

    @app.get("/api/runs")
    async def runs():
        return runtime.store.list_runs()

    @app.post("/api/runs")
    async def submit(body: Mission):
        if not body.goal.strip():
            raise ValueError("Mission goal must not be blank")
        return runtime.submit(body.goal, body.source, body.max_steps)

    @app.get("/api/runs/{run_id}")
    async def detail(run_id: str):
        return {
            "run": runtime.store.get_run(run_id),
            "steps": runtime.store.list_steps(run_id),
        }

    @app.get("/api/runs/{run_id}/wait")
    async def wait_run(
        run_id: str, timeout_s: float = Query(default=300.0, gt=0, le=900.0)
    ):
        try:
            run = await runtime.missions.wait(run_id, timeout_s=timeout_s)
        except TimeoutError:
            current = runtime.store.get_run(run_id)
            return JSONResponse(
                {"detail": "Run still active", "run": current.model_dump()}, 504
            )
        approvals = [
            item
            for item in runtime.store.list_approvals(status="pending")
            if item.run_id == run_id
        ]
        return {"run": run, "approvals": approvals}

    @app.post("/api/runs/{run_id}/cancel")
    async def cancel(run_id: str):
        return await runtime.missions.cancel(run_id)

    @app.get("/api/approvals")
    async def approvals():
        return runtime.store.list_approvals()

    @app.post("/api/approvals/{approval_id}/approve")
    async def approve(approval_id: str, body: Edit | None = None):
        return await runtime.approve(approval_id, body.edited_text if body else None)

    @app.post("/api/approvals/{approval_id}/reject")
    async def reject(approval_id: str):
        return runtime.reject(approval_id)

    @app.post("/api/watch/toggle")
    async def toggle(body: Watch):
        if body.enabled:
            runtime.require_phone()
            if runtime.arbiter.takeover_active:
                raise LeaseUnavailable("Emergency takeover is active")
        await runtime.watch.set_enabled(body.enabled)
        runtime.status_changed()
        return runtime.status()

    @app.post("/api/emergency-stop")
    async def stop(body: Takeover):
        await runtime.emergency_stop(body.active)
        return runtime.status()

    @app.websocket("/ws/events")
    async def events(ws: WebSocket):
        await stream_events(ws, runtime)

    return app
