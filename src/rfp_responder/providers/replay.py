"""Record live LLM responses to a JSONL cassette and replay them offline."""

from __future__ import annotations

import hashlib
import json
import time
from pathlib import Path

from .base import LLMRequest, LLMResponse, Provider, ProviderError


def request_key(request: LLMRequest) -> str:
    raw = json.dumps([request.task, request.system, request.user], ensure_ascii=False)
    return hashlib.sha256(raw.encode()).hexdigest()[:24]


class RecordingProvider(Provider):
    """Wraps a live provider and appends every response to a cassette file."""

    def __init__(self, inner: Provider, path: str | Path):
        super().__init__(inner.model)
        self.name = inner.name
        self.inner = inner
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)

    async def complete(self, request: LLMRequest) -> LLMResponse:
        resp = await self.inner.complete(request)
        with self.path.open("a", encoding="utf-8") as fh:
            record = {
                "key": request_key(request),
                "task": request.task,
                "text": resp.text,
                "provider": resp.provider,
                "model": resp.model,
            }
            fh.write(json.dumps(record, ensure_ascii=False) + "\n")
        return resp


class ReplayProvider(Provider):
    """Serves responses recorded earlier; fails loudly on a cache miss."""

    name = "replay"

    def __init__(self, path: str | Path):
        self.records: dict[str, dict] = {}
        for line in Path(path).read_text(encoding="utf-8").splitlines():
            if line.strip():
                rec = json.loads(line)
                self.records[rec["key"]] = rec
        model = next(iter(self.records.values()), {}).get("model", "unknown")
        super().__init__(f"replay:{model}")

    async def complete(self, request: LLMRequest) -> LLMResponse:
        started = time.perf_counter()
        rec = self.records.get(request_key(request))
        if rec is None:
            raise ProviderError(f"No recorded response for task {request.task!r}")
        return self._response(rec["text"], started)
