"""Mount a private, opt-in evaluation page in a FastAPI application."""

import asyncio
import json
import secrets
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse

from .session import PHRASE, OutOfSequence, Trial

WEB = Path(__file__).parent / "web"
ASSETS = WEB.parents[1] / "docs" / "assets"
# Never mount the checkout or let a request choose a filesystem path.
FILES = {
    "trial.js": WEB / "trial.js",
    "trial.css": WEB / "trial.css",
    "base.css": ASSETS / "style.css",
    "capture.js": ASSETS / "capture.js",
    "mark.svg": ASSETS / "mark.svg",
    **{f"fonts/{font.name}": font for font in (ASSETS / "fonts").glob("*.ttf")},
}
HEADERS = {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": (
        "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; "
        "font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; "
        "frame-ancestors 'none'"
    ),
}
MAX_BODY = 2048
LIFETIME = 30 * 60
MAX_TRIALS = 64


@dataclass(repr=False)
class Entry:
    owner: str
    trial: Trial
    expiry: asyncio.TimerHandle


class Registry:
    """Single event loop only. Each expiry also fires when there is no traffic."""

    def __init__(self):
        self.trials: dict[str, Entry] = {}
        self.starts = deque()

    def start(self, owner):
        loop = asyncio.get_running_loop()
        now = loop.time()
        while self.starts and self.starts[0] <= now - 60:
            self.starts.popleft()
        if len(self.starts) >= 16 or len(self.trials) >= MAX_TRIALS:
            raise HTTPException(429, "Pilot capacity reached. Try again later.")
        self.starts.append(now)
        token = secrets.token_urlsafe(32)
        expiry = loop.call_later(LIFETIME, self.trials.pop, token, None)
        entry = Entry(owner, Trial(), expiry)
        self.trials[token] = entry
        return {"token": token, "phrase": PHRASE, "lifetime": LIFETIME, **entry.trial.summary()}

    def lookup(self, token, owner):
        entry = self.trials.get(token)
        if not entry or entry.owner != owner:
            raise HTTPException(404, "Trial unavailable.")
        if entry.expiry.when() <= asyncio.get_running_loop().time():
            self.erase(token)
            raise HTTPException(404, "Trial unavailable.")
        return entry.trial

    def erase(self, token):
        self.trials.pop(token).expiry.cancel()


def unique_fields(pairs):
    data = dict(pairs)
    if len(pairs) != len(data):
        raise ValueError("Duplicate field.")
    return data


async def read_body(request):
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        raise HTTPException(415, "Use JSON.")
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_BODY:
            raise HTTPException(413, "Payload too large.")
        body.extend(chunk)
    try:
        data = json.loads(body.decode("utf-8"), object_pairs_hook=unique_fields)
        if isinstance(data, dict):
            return data
    except (ValueError, RecursionError):
        pass
    raise HTTPException(400, "Invalid payload.")


def create_router(*, origin: str, participant: Callable) -> APIRouter:
    """participant must resolve a stable, trusted session ID or deny the request."""
    url = urlsplit(origin)
    local = url.hostname in {"localhost", "127.0.0.1", "::1"}
    if (
        not url.hostname
        or url.username is not None
        or url.scheme not in ({"http", "https"} if local else {"https"})
        or origin != f"{url.scheme}://{url.netloc}"
        or url.netloc != url.netloc.lower()
        or url.netloc.endswith(":")
        or url.port == (443 if url.scheme == "https" else 80)
    ):
        raise ValueError("Supply an exact HTTPS origin, or HTTP on loopback.")
    registry = Registry()
    scope = Depends(participant)

    async def check_request(request: Request, owner=scope):
        if type(owner) is not str or not owner or len(owner) > 256:
            raise HTTPException(403, "Private trial.")
        if request.headers.get("host") != url.netloc or request.url.query:
            raise HTTPException(403, "Unexpected request target.")
        if request.method == "POST" and (
            request.headers.get("origin") != origin
            or request.headers.get("x-keyprint") != "pilot-v1"
        ):
            raise HTTPException(403, "Same-origin requests only.")

    router = APIRouter(
        prefix="/keyprint", dependencies=[Depends(check_request)], include_in_schema=False
    )

    @router.get("/")
    async def page():
        return FileResponse(WEB / "index.html", headers=HEADERS)

    @router.get("/{asset:path}")
    async def asset_file(asset: str):
        if asset not in FILES:
            raise HTTPException(404)
        return FileResponse(FILES[asset], headers=HEADERS)

    @router.post("/start")
    async def start(request: Request, owner=scope):
        payload = await read_body(request)
        if set(payload) != {"consent"} or payload["consent"] is not True:
            raise HTTPException(400, "Opt in to start.")
        return JSONResponse(registry.start(owner), headers=HEADERS, status_code=201)

    @router.post("/sample")
    async def sample(request: Request, owner=scope):
        payload = await read_body(request)
        # No await between checking the step and committing the new count.
        trial = registry.lookup(request.headers.get("x-keyprint-trial"), owner)
        try:
            result = trial.record(payload)
        except OutOfSequence:
            raise HTTPException(409, "Wrong step or trial completed.") from None
        except ValueError:
            raise HTTPException(400, "Invalid timing sample.") from None
        return JSONResponse(result, headers=HEADERS)

    @router.post("/end")
    async def end(request: Request, owner=scope):
        if await read_body(request):
            raise HTTPException(400, "Expected an empty object.")
        token = request.headers.get("x-keyprint-trial")
        registry.lookup(token, owner)
        registry.erase(token)
        return JSONResponse({"deleted": True}, headers=HEADERS)

    return router
