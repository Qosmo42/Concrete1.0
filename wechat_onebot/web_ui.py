import argparse
import asyncio
import hmac
import json
import logging
import os
import webbrowser
from pathlib import Path

from aiohttp import WSMsgType, web

from .autostart import get_autostart_status, set_autostart
from .config import Config
from .runtime import BridgeRuntime

log = logging.getLogger(__name__)
ROOT_DIR = Path(__file__).resolve().parent.parent
WEBUI_INDEX = Path(__file__).parent / "webui" / "index.html"
RUNTIME_KEY = web.AppKey("runtime", BridgeRuntime)
STATIC_MIME = {
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
}
STATIC_SUFFIXES = set(STATIC_MIME)


async def _json_object(request: web.Request) -> dict:
    body = json.loads(await request.read() or b"{}")
    if not isinstance(body, dict):
        raise ValueError("请求体必须是 JSON 对象")
    return body


def _attachment(data: dict, filename: str) -> web.Response:
    return web.json_response(data, headers={"Content-Disposition": f'attachment; filename="{filename}"'})


def _check_auth(request: web.Request, admin_token: str) -> bool:
    if not admin_token:
        return True
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer ") and hmac.compare_digest(auth[7:].strip(), admin_token):
        return True
    cookie = request.cookies.get("wechat_onebot_admin", "")
    if cookie and hmac.compare_digest(cookie, admin_token):
        return True
    query_tok = request.query.get("token", "")
    if query_tok and hmac.compare_digest(query_tok, admin_token):
        return True
    return False


def create_app(runtime: BridgeRuntime, *, admin_token: str = "", auto_start: bool = False) -> web.Application:
    @web.middleware
    async def auth_middleware(request: web.Request, handler):
        if request.path.startswith(("/api/", "/ws/")) and request.path != "/api/auth/login":
            if not _check_auth(request, admin_token):
                return web.json_response({"error": "unauthorized"}, status=401)
        return await handler(request)

    app = web.Application(middlewares=[auth_middleware])
    app[RUNTIME_KEY] = runtime

    async def index(_request: web.Request):
        return web.FileResponse(WEBUI_INDEX, headers={"Cache-Control": "no-cache"})

    async def static_file(request: web.Request):
        name = request.match_info["filename"]
        suffix = Path(name).suffix.lower()
        if any(c in name for c in "/\\:\0") or suffix not in STATIC_SUFFIXES:
            raise web.HTTPNotFound()
        try:
            root = WEBUI_INDEX.parent.resolve(strict=True)
            path = (root / name).resolve(strict=True)
        except (OSError, RuntimeError, ValueError):
            raise web.HTTPNotFound() from None
        if path.parent != root or path.suffix.lower() not in STATIC_SUFFIXES or not path.is_file():
            raise web.HTTPNotFound()
        return web.FileResponse(path, headers={
            "Content-Type": STATIC_MIME[suffix],
            "Cache-Control": "no-cache",
        })

    async def auth_status(request: web.Request):
        return web.json_response({
            "auth_required": bool(admin_token),
            "authenticated": _check_auth(request, admin_token),
        })

    async def auth_login(request: web.Request):
        if not admin_token:
            return web.json_response({"ok": True})
        body = await request.json()
        supplied = str(body.get("token") or "")
        if not hmac.compare_digest(supplied, admin_token):
            return web.json_response({"error": "invalid token"}, status=401)
        resp = web.json_response({"ok": True})
        resp.set_cookie("wechat_onebot_admin", admin_token, httponly=True, samesite="Lax")
        return resp

    async def get_overview(_request: web.Request):
        return web.json_response(runtime.overview())

    async def bridge_control(request: web.Request):
        action = request.match_info["action"]
        if action == "start":
            return web.json_response(await runtime.start())
        if action == "stop":
            return web.json_response(await runtime.stop())
        if action == "reload":
            return web.json_response(await runtime.reload())
        return web.json_response({"error": "unknown bridge action"}, status=400)

    async def get_config(_request: web.Request):
        return web.json_response(runtime.public_config())

    async def put_config(request: web.Request):
        try:
            body = await request.json()
            updated = runtime.update_config(body)
            if body.get("reload") and runtime.state == "running":
                await runtime.reload()
            return web.json_response({"ok": True, "config": updated, "overview": runtime.overview()})
        except Exception as exc:
            return web.json_response({"error": str(exc)}, status=400)

    async def get_accounts(_request: web.Request):
        try:
            return web.json_response({"items": await runtime.fetch_accounts()})
        except Exception as exc:
            return web.json_response({"error": f"{type(exc).__name__}: {exc}", "items": []}, status=502)

    async def get_chats(request: web.Request):
        refresh = request.query.get("refresh", "").lower() in ("1", "true", "yes")
        query = request.query.get("q", "")
        try:
            data = await runtime.fetch_chats(refresh=refresh, query=query)
            return web.json_response(data)
        except Exception as exc:
            return web.json_response({"error": f"{type(exc).__name__}: {exc}"}, status=502)

    async def put_policy(request: web.Request):
        try:
            body = await request.json()
            policy = runtime.update_policy(body)
            return web.json_response({"ok": True, "policy": policy, "overview": runtime.overview()})
        except Exception as exc:
            return web.json_response({"error": str(exc)}, status=400)

    async def get_traces(_request: web.Request):
        return web.json_response({"items": list(runtime.traces), "stats": dict(runtime.stats)})

    async def clear_traces(_request: web.Request):
        runtime.traces.clear()
        return web.json_response({"ok": True})

    async def run_selftest(_request: web.Request):
        return web.json_response(await runtime.run_selftest())

    async def detailed_health(_request: web.Request):
        return web.json_response(await runtime.detailed_health())

    async def set_guard_mode(request: web.Request):
        try:
            body = await _json_object(request)
            policy = runtime.set_guard_mode(body.get("mode", ""))
        except ValueError as exc:
            return web.json_response({"error": str(exc)}, status=400)
        return web.json_response({"ok": True, "policy": policy, "overview": runtime.overview()})

    async def get_guard_rules(_request: web.Request):
        return web.json_response(runtime.guard_rules.to_dict())

    async def put_guard_rules(request: web.Request):
        try:
            rules = runtime.update_guard_rules(await _json_object(request))
        except ValueError as exc:
            return web.json_response({"error": str(exc)}, status=400)
        return web.json_response({"ok": True, "guard_rules": rules, "overview": runtime.overview()})

    async def get_autostart(_request: web.Request):
        try:
            return web.json_response(get_autostart_status(ROOT_DIR))
        except OSError as exc:
            return web.json_response({"error": str(exc)}, status=500)

    async def put_autostart(request: web.Request):
        try:
            body = await _json_object(request)
            enabled = body.get("enabled")
            if not isinstance(enabled, bool):
                raise ValueError("enabled 必须是布尔值")
            return web.json_response(set_autostart(enabled, ROOT_DIR))
        except ValueError as exc:
            return web.json_response({"error": str(exc)}, status=400)
        except OSError as exc:
            return web.json_response({"error": str(exc)}, status=500)

    async def list_snapshots(_request: web.Request):
        return web.json_response({"items": runtime.list_snapshots()})

    async def rollback_config(request: web.Request):
        try:
            body = await _json_object(request)
            reload = body.get("reload", False)
            if not isinstance(reload, bool):
                raise ValueError("reload 必须是布尔值")
            result = await runtime.rollback_snapshot(body.get("revision", ""), reload=reload)
        except FileNotFoundError as exc:
            return web.json_response({"error": str(exc)}, status=404)
        except (ValueError, TypeError, OverflowError) as exc:
            return web.json_response({"error": str(exc)}, status=400)
        return web.json_response(result)

    async def export_config(_request: web.Request):
        return _attachment(runtime.export_config(), "wechat-onebot-config.json")

    async def import_config(request: web.Request):
        try:
            payload = await _json_object(request)
            result = await runtime.import_config(payload, reload=bool(payload.get("reload")))
        except (ValueError, TypeError, OverflowError) as exc:
            return web.json_response({"error": str(exc)}, status=400)
        return web.json_response(result)

    async def test_connection(request: web.Request):
        try:
            body = await _json_object(request)
        except ValueError as exc:
            return web.json_response({"error": str(exc)}, status=400)
        return web.json_response(await runtime.test_connection(
            api_base=body.get("api_base", ""), token=body.get("token", ""),
        ))

    async def filehelper_probe(request: web.Request):
        try:
            body = await _json_object(request)
            if "thread_id" in body and str(body["thread_id"]).strip() not in ("", "filehelper"):
                return web.json_response(
                    {"error": "安全限制：探针测试仅允许发送到文件传输助手 (filehelper)"}, status=400,
                )
            result = await runtime.send_filehelper_probe(custom_text=str(body.get("text") or ""))
        except (RuntimeError, ValueError) as exc:
            return web.json_response({"error": str(exc)}, status=400)
        return web.json_response(result)

    async def storage_stats(_request: web.Request):
        return web.json_response(runtime.storage_stats())

    async def clear_cache(_request: web.Request):
        try:
            return web.json_response(runtime.clear_media_cache())
        except ValueError as exc:
            return web.json_response({"error": str(exc)}, status=400)

    async def export_diagnostics(_request: web.Request):
        return _attachment(runtime.export_diagnostics(), "wechat-onebot-diagnostics.json")

    async def ws_events(request: web.Request):
        ws = web.WebSocketResponse(heartbeat=25)
        await ws.prepare(request)
        q = runtime.subscribe()
        try:
            await ws.send_json({"type": "overview", "data": runtime.overview()})
            await ws.send_json({"type": "traces_snapshot", "data": list(runtime.traces)})

            async def reader():
                async for msg in ws:
                    if msg.type in (WSMsgType.CLOSE, WSMsgType.ERROR):
                        break

            read_task = asyncio.create_task(reader())
            try:
                while not read_task.done():
                    try:
                        frame = await asyncio.wait_for(q.get(), timeout=1.0)
                        await ws.send_json(frame)
                    except TimeoutError:
                        continue
            finally:
                read_task.cancel()
                await asyncio.gather(read_task, return_exceptions=True)
        finally:
            runtime.unsubscribe(q)
        return ws

    app.router.add_get("/", index)
    app.router.add_get("/api/auth/status", auth_status)
    app.router.add_post("/api/auth/login", auth_login)
    app.router.add_get("/api/overview", get_overview)
    app.router.add_post("/api/bridge/{action}", bridge_control)
    app.router.add_get("/api/config", get_config)
    app.router.add_put("/api/config", put_config)
    app.router.add_get("/api/accounts", get_accounts)
    app.router.add_get("/api/chats", get_chats)
    app.router.add_put("/api/policy", put_policy)
    app.router.add_get("/api/traces", get_traces)
    app.router.add_post("/api/traces/clear", clear_traces)
    app.router.add_post("/api/selftest", run_selftest)
    app.router.add_get("/ws/events", ws_events)
    app.router.add_get("/static/{filename}", static_file)
    app.router.add_get("/api/v1/health/detailed", detailed_health)
    app.router.add_post("/api/v1/guard/mode", set_guard_mode)
    app.router.add_get("/api/v1/guard/rules", get_guard_rules)
    app.router.add_put("/api/v1/guard/rules", put_guard_rules)
    app.router.add_get("/api/v1/system/autostart", get_autostart)
    app.router.add_put("/api/v1/system/autostart", put_autostart)
    app.router.add_get("/api/v1/config/snapshots", list_snapshots)
    app.router.add_post("/api/v1/config/rollback", rollback_config)
    app.router.add_get("/api/v1/config/export", export_config)
    app.router.add_post("/api/v1/config/import", import_config)
    app.router.add_post("/api/v1/test-connection", test_connection)
    app.router.add_post("/api/v1/sandbox/filehelper/test", filehelper_probe)
    app.router.add_get("/api/v1/storage/stats", storage_stats)
    app.router.add_post("/api/v1/storage/clear-cache", clear_cache)
    app.router.add_get("/api/v1/diagnostics/export", export_diagnostics)

    async def on_startup(_app: web.Application):
        if auto_start:
            await runtime.start()

    async def on_shutdown(_app: web.Application):
        await runtime.stop()

    app.on_startup.append(on_startup)
    app.on_shutdown.append(on_shutdown)
    return app


def main(argv=None):
    parser = argparse.ArgumentParser(description="wechat-onebot Web GUI & Bridge Server")
    parser.add_argument("--web-host", default=os.getenv("WECHAT_ONEBOT_WEB_HOST", "127.0.0.1"))
    parser.add_argument("--web-port", type=int, default=int(os.getenv("WECHAT_ONEBOT_WEB_PORT", "6188")))
    parser.add_argument("--web-token", default=os.getenv("WECHAT_ONEBOT_WEB_TOKEN", ""))
    parser.add_argument("--config-file", type=Path,
                        default=Path(os.getenv("WECHAT_ONEBOT_CONFIG_FILE", "data/config.json")))
    parser.add_argument("--token-file", type=Path,
                        default=Path(os.getenv("WECHAT_ONEBOT_TOKEN_FILE", "data/agent_wechat_token.txt")))
    parser.add_argument("--no-auto-start", action="store_true",
                        help="Launch Web GUI without auto-starting the bridge")
    parser.add_argument("--open-browser", action="store_true",
                        help="Open the Web GUI automatically in the default browser after startup")
    parser.add_argument("--autostart", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    if args.autostart:
        # Windows Run does not set the working directory for relative data paths.
        os.chdir(ROOT_DIR)

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    if args.web_host not in ("127.0.0.1", "localhost", "::1") and not args.web_token:
        log.warning("Web GUI is bound to %s without --web-token! Set WECHAT_ONEBOT_WEB_TOKEN for LAN exposure.",
                    args.web_host)

    runtime = BridgeRuntime(
        config_path=args.config_file,
        base_config=Config(db_path=Path("data/bridge_live.db"), media_cache_dir=Path("data/media_live")),
        token_file=args.token_file,
    )
    app = create_app(runtime, admin_token=args.web_token, auto_start=not args.no_auto_start)
    open_host = "127.0.0.1" if args.web_host in ("0.0.0.0", "::", "") else args.web_host
    gui_url = f"http://{open_host}:{args.web_port}"
    if args.open_browser:
        async def _open_browser(_app: web.Application):
            async def _delayed():
                await asyncio.sleep(0.4)
                webbrowser.open(gui_url)
            asyncio.create_task(_delayed())
        app.on_startup.append(_open_browser)
    log.info("Web GUI ready at %s", gui_url)
    web.run_app(app, host=args.web_host, port=args.web_port, print=None)


if __name__ == "__main__":
    main()
