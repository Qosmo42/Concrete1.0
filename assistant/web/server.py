"""FastAPI + WebSocket server for the Local AI Assistant Web Dashboard."""

from __future__ import annotations

import asyncio
import json
import platform
import uuid
from pathlib import Path
from typing import Any, Dict

import psutil
import uvicorn
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse

from assistant.agent import LocalAIAgent
from assistant.config import load_config


STATIC_DIR = Path(__file__).resolve().parent / "static"

app = FastAPI(title="Nexus Local AI Assistant")
config = load_config()
agent = LocalAIAgent(config)


@app.get("/", response_class=HTMLResponse)
async def index() -> HTMLResponse:
    html_path = STATIC_DIR / "index.html"
    return HTMLResponse(content=html_path.read_text(encoding="utf-8"))


@app.get("/api/status")
async def api_status() -> Dict[str, Any]:
    mem = psutil.virtual_memory()
    disk = psutil.disk_usage("C:\\" if platform.system().lower() == "windows" else "/")
    return {
        "os": f"{platform.system()} {platform.release()}",
        "model": config.ollama.model,
        "ollama_host": config.ollama.host,
        "confirm_sensitive_actions": config.safety.confirm_sensitive_actions,
        "cpu_percent": psutil.cpu_percent(interval=0.1),
        "ram_percent": mem.percent,
        "ram_used_gb": round(mem.used / (1024**3), 1),
        "ram_total_gb": round(mem.total / (1024**3), 1),
        "disk_percent": disk.percent,
        "tools": [
            {"name": t["function"]["name"], "description": t["function"]["description"]}
            for t in agent.registry.get_ollama_tools()
        ],
    }


@app.post("/api/reset")
async def api_reset() -> Dict[str, str]:
    agent.reset_history()
    return {"status": "reset"}


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket) -> None:
    await ws.accept()
    pending_confirms: Dict[str, asyncio.Future[str]] = {}

    async def send_json(payload: Dict[str, Any]) -> None:
        await ws.send_text(json.dumps(payload))

    async def confirm_cb(tool_name: str, args: Dict[str, Any], reason: str) -> bool:
        req_id = str(uuid.uuid4())
        loop = asyncio.get_running_loop()
        fut: asyncio.Future[str] = loop.create_future()
        pending_confirms[req_id] = fut

        await send_json({
            "type": "confirm_request",
            "id": req_id,
            "tool": tool_name,
            "args": args,
            "reason": reason,
        })

        decision = await fut
        if decision == "always":
            agent.safety.allow_always(tool_name)
            return True
        return decision == "yes"

    try:
        while True:
            raw = await ws.receive_text()
            msg = json.loads(raw)
            mtype = msg.get("type")

            if mtype == "confirm_response":
                req_id = msg.get("id", "")
                fut = pending_confirms.pop(req_id, None)
                if fut and not fut.done():
                    fut.set_result(msg.get("decision", "no"))
            elif mtype == "chat":
                user_text = (msg.get("message") or "").strip()
                if not user_text:
                    continue
                # Run agent turn in background task so WS can continue receiving confirm_response
                asyncio.create_task(
                    agent.run_turn(user_text, on_event=send_json, confirm_cb=confirm_cb)
                )
    except WebSocketDisconnect:
        for fut in pending_confirms.values():
            if not fut.done():
                fut.set_result("no")


def main() -> None:
    uvicorn.run(
        "assistant.web.server:app",
        host=config.web_dashboard.host,
        port=config.web_dashboard.port,
        reload=False,
    )


if __name__ == "__main__":
    main()
