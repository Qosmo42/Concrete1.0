import asyncio
import logging
import time

import aiohttp

log = logging.getLogger(__name__)


class ReverseWSClient:
    def __init__(self, config, session):
        self.cfg = config
        self.session = session
        self.ready = asyncio.Event()
        self.closed = False
        self.ws = self.runner = None

    def meta(self, kind, **fields):
        return dict(time=int(time.time()), self_id=self.cfg.self_id, post_type="meta_event",
                    meta_event_type=kind, **fields)

    async def send(self, event):
        while not self.closed:
            await self.ready.wait()
            ws = self.ws
            if self.closed:
                break
            try:
                await ws.send_json(event)
                return
            except (aiohttp.ClientError, OSError, RuntimeError):
                if self.ws is ws:
                    self.ready.clear()
                    await ws.close()
        raise asyncio.CancelledError

    async def heartbeat(self, ws):
        interval = self.cfg.heartbeat_interval
        try:
            while True:
                await asyncio.sleep(interval)
                await ws.send_json(self.meta("heartbeat", interval=int(interval * 1000),
                                             status=dict(online=True, good=True)))
        finally:
            await ws.close()

    async def run(self, callback):
        self.runner = asyncio.current_task()
        cfg = self.cfg
        headers = {"X-Self-ID": str(cfg.self_id), "X-Client-Role": "Universal"}
        if cfg.ws_token:
            headers["Authorization"] = "Bearer " + cfg.ws_token
        delay = cfg.reconnect_initial
        while not self.closed:
            try:
                async with self.session.ws_connect(cfg.ws_url, headers=headers, heartbeat=30) as ws:
                    await ws.send_json(self.meta("lifecycle", sub_type="connect"))
                    delay = cfg.reconnect_initial
                    self.ws = ws
                    self.ready.set()
                    beat = asyncio.create_task(self.heartbeat(ws))
                    try:
                        async for frame in ws:
                            if frame.type != aiohttp.WSMsgType.TEXT:
                                continue
                            try:
                                req = frame.json()
                                if not isinstance(req, dict) or "action" not in req:
                                    continue
                            except ValueError:
                                log.warning("Invalid WS JSON")
                                continue
                            try:
                                reply = await callback(req["action"], req.get("params") or {})
                            except Exception:
                                log.exception("Action failed")
                                reply = dict(status="failed", retcode=100, data=None)
                            if "echo" in req:
                                reply["echo"] = req["echo"]
                            await ws.send_json(reply)
                    finally:
                        self.ready.clear()
                        beat.cancel()
                        await asyncio.gather(beat, return_exceptions=True)
            except Exception as exc:
                log.warning("WebSocket disconnected (%s)", type(exc).__name__)
            if not self.closed:
                await asyncio.sleep(delay)
                delay = min(cfg.reconnect_max, delay * 2)

    async def close(self):
        self.closed = True
        self.ready.set()
        if self.runner and self.runner != asyncio.current_task():
            self.runner.cancel()
            await asyncio.gather(self.runner, return_exceptions=True)
        if self.ws:
            await self.ws.close()
