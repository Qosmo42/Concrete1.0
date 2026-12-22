import asyncio
import json
import logging
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Protocol
from urllib.parse import quote, urlsplit, urlunsplit
from uuid import uuid4

import aiohttp

from .config import Config

log = logging.getLogger(__name__)

UPLOAD_TYPES = {
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
    ".gif": "image/gif", ".webp": "image/webp",
}


class WeChatBackend(Protocol):
    async def accounts(self) -> list[dict]: ...
    async def contacts(self) -> list[dict]: ...
    async def groups(self) -> list[dict]: ...
    async def members(self, room: str) -> list[dict]: ...
    async def message(self, wx_id: str) -> dict: ...
    async def image(self, wx_id: str) -> tuple[bytes, str]: ...
    async def upload(self, path: Path, filename: str | None = None) -> str: ...
    async def send(self, body: dict) -> dict: ...
    async def recall(self, wx_id: str, server_id: str) -> None: ...
    async def download(self, url: str) -> tuple[bytes, str]: ...
    def events(self) -> AsyncIterator[dict]: ...


def encode(value):
    return quote(str(value), safe="")


async def read_sse(content):
    data = []
    event_id = event_type = ""
    async for raw in content:
        line = raw.decode("utf-8-sig", errors="replace").rstrip("\r\n")
        if line:
            key, _, value = line.partition(":")
            value = value.removeprefix(" ")
            if key == "data":
                data.append(value)
            elif key == "id":
                event_id = value
            elif key == "event":
                event_type = value
            continue
        if data:
            try:
                event = json.loads("\n".join(data))
                if isinstance(event, dict):
                    event.setdefault("cursor", event_id)
                    event.setdefault("kind", event_type)
                    yield event
            except ValueError:
                log.warning("Skipping invalid SSE JSON")
        data = []
        event_id = event_type = ""


class HttpWeChatBackend:
    def __init__(self, config: Config, session: aiohttp.ClientSession):
        self.config = config
        self.session = session
        self.account_id = config.account_id
        self.cursor = None
        self.headers = {"Authorization": f"Bearer {config.token}"} if config.token else {}

    @property
    def root(self):
        return self.config.api_base.rstrip("/") + "/accounts"

    def url(self, path):
        if not self.account_id:
            raise ValueError("account not selected")
        return f"{self.root}/{encode(self.account_id)}/{path}"

    async def _request(self, url, *, params=None, body=None, file=None, binary=False, external=False):
        cfg = self.config
        method = "POST" if body is not None or file else "GET"
        headers = {} if external else self.headers.copy()
        if body is not None:
            headers["Idempotency-Key"] = str(uuid4())
        delay = cfg.reconnect_initial
        for attempt in range(cfg.retries + 1):
            form = None
            if file:
                name, blob, content_type = file
                form = aiohttp.FormData()
                form.add_field("file", blob, filename=name, content_type=content_type)
            try:
                async with self.session.request(
                    method, url, params=params, json=body, data=form, headers=headers,
                    timeout=aiohttp.ClientTimeout(total=cfg.request_timeout), allow_redirects=external,
                ) as response:
                    response.raise_for_status()
                    if response.status >= 300:
                        raise ValueError("unexpected API redirect")
                    if binary:
                        return await response.read(), response.content_type
                    if not await response.read():
                        return {}
                    return await response.json(content_type=None)
            except (aiohttp.ClientError, TimeoutError) as exc:
                if isinstance(exc, aiohttp.ClientResponseError) and exc.status not in (
                    408, 429, 500, 502, 503, 504
                ):
                    raise
                if attempt == cfg.retries:
                    raise
                log.warning("%s failed (%s), retrying in %.2fs", method, type(exc).__name__, delay)
                await asyncio.sleep(delay)
                delay = min(cfg.reconnect_max, delay * 2)

    async def _list(self, url):
        result, seen = [], set()
        params = {}
        while True:
            page = await self._request(url, params=params)
            result.extend(page["items"])
            cursor = page.get("nextCursor")
            if cursor in (None, ""):
                return result
            if cursor in seen:
                raise ValueError("repeated pagination cursor")
            seen.add(cursor)
            params = {"cursor": str(cursor)}

    async def accounts(self):
        return await self._list(self.root)

    async def contacts(self):
        return await self._list(self.url("contacts"))

    async def groups(self):
        return await self._list(self.url("groups"))

    async def members(self, room):
        return await self._list(self.url(f"groups/{encode(room)}/members"))

    async def message(self, wx_id):
        return await self._request(self.url(f"messages/{encode(wx_id)}"))

    async def thread_messages(self, room, limit=20):
        page = await self._request(
            self.url(f"threads/{encode(room)}/messages"),
            params={"limit": str(max(1, min(int(limit), 100)))},
        )
        return list(page.get("items") or [])

    async def image(self, wx_id):
        url = self.url(f"messages/{encode(wx_id)}")
        try:
            return await self._request(url + "/image", binary=True)
        except aiohttp.ClientResponseError as exc:
            if exc.status != 404:
                raise
            media = await self._request(url + "/media")
            available = (item for item in media.get("items", [])
                         if item.get("state") == "available" and item.get("contentUrl"))

            def priority(item):
                variant = item.get("variant") or item.get("kind") or item.get("type")
                return {"original": 0, "standard": 1, "thumbnail": 2}.get(variant, 3)

            item = min(available, key=priority, default=None)
            if not item:
                raise
            # Keep authenticated downloads on the configured API origin.
            base = urlsplit(self.config.api_base)
            content = urlsplit(item["contentUrl"])
            url = urlunsplit((base.scheme, base.netloc, content.path, content.query, ""))
            return await self._request(url, binary=True)

    async def download(self, url):
        return await self._request(url, binary=True, external=True)

    async def upload(self, path, filename=None):
        blob = await asyncio.to_thread(path.read_bytes)
        upload_name = filename or path.name
        content_type = UPLOAD_TYPES.get(Path(upload_name).suffix.lower(), "application/octet-stream")
        result = await self._request(self.url("uploads"), file=(upload_name, blob, content_type))
        upload_id = result.get("id") or result.get("uploadId") or result.get("sourceId")
        if not upload_id:
            raise ValueError("upload response missing id")
        return str(upload_id)

    async def send(self, body):
        response = await self._request(self.url("sends"), body=body)
        msg = response.get("message") or response
        mid = msg.get("messageId") or msg.get("localMessageId")
        if mid:
            return dict(msg, messageId=mid, serverId=msg.get("serverId") or msg.get("serverMessageId"))
        task_id = str(response.get("id") or "")
        state = response.get("state")
        if state in ("failed", "canceled", "cancelled"):
            raise RuntimeError(response.get("reason") or state)
        if not task_id or task_id.startswith("msg_") or state not in ("queued", "running", "pending"):
            return response

        media = task_id.startswith("job_")
        endpoint = "media-jobs" if media else "sends"
        url = self.url(f"{endpoint}/{encode(task_id)}")
        async with asyncio.timeout(15):
            for _ in range(60):
                await asyncio.sleep(0.25)
                status = await self._request(url)
                state = status.get("state")
                if state in ("failed", "canceled", "cancelled"):
                    raise RuntimeError(status.get("reason") or state)
                if state in ("accepted", "completed", "succeeded", "sent"):
                    break
            else:
                raise TimeoutError(f"send {task_id} timed out")

        # Delivery is confirmed. Local projection can lag behind the acknowledgement.
        sid = None
        try:
            async with asyncio.timeout(2.25):
                for attempt in range(9):
                    if attempt:
                        await asyncio.sleep(0.25)
                        status = await self._request(url)
                    result = status.get("result") or status
                    if media:
                        mid = (result.get("messageIds") or [None])[0]
                        sid = (result.get("serverMessageId") or status.get("serverMessageId")
                               or result.get("serverId") or status.get("serverId") or sid)
                    else:
                        mid = result.get("localMessageId") or result.get("messageId")
                        sid = result.get("serverId") or status.get("serverId") or sid
                    if mid:
                        return dict(id=task_id, messageId=mid, serverId=sid)
        except (aiohttp.ClientError, TimeoutError, ValueError) as exc:
            log.warning("Could not fetch local ID for accepted send %s (%s)", task_id, exc)
        return dict(id=task_id, messageId=f"srv:{sid}" if sid else task_id, serverId=sid)

    async def recall(self, wx_id, server_id):
        await self._request(self.url(f"messages/{encode(wx_id)}/recall"),
                            body={"serverId": str(server_id)} if server_id else {})

    async def events(self):
        cfg = self.config
        delay = cfg.reconnect_initial
        while True:
            headers = {**self.headers, "Accept": "text/event-stream"}
            params = {"newest": "true"}
            if self.cursor:
                headers["Last-Event-ID"] = self.cursor
                params = {"after": self.cursor}
            try:
                async with self.session.get(
                    self.url("events/stream"), headers=headers, params=params,
                    timeout=aiohttp.ClientTimeout(total=None, sock_connect=cfg.request_timeout),
                    allow_redirects=False,
                ) as response:
                    response.raise_for_status()
                    async for event in read_sse(response.content):
                        yield event
                        # Advance only after the consumer finishes handling this event.
                        if event.get("cursor") not in (None, ""):
                            self.cursor = str(event["cursor"])
                        delay = cfg.reconnect_initial
            except (aiohttp.ClientError, TimeoutError, ValueError) as exc:
                log.warning("SSE disconnected (%s)", type(exc).__name__)
            await asyncio.sleep(delay)
            delay = min(cfg.reconnect_max, delay * 2)
