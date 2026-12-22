"""Push notifications over ntfy. Bodies stay neutral: a title and a task id, nothing else."""
from __future__ import annotations

import logging

import httpx

from .config import Settings

log = logging.getLogger(__name__)
TAGS = {"approval": "ballot_box_with_check", "human": "telephone_receiver", "done": "white_check_mark",
        "failed": "x", "unclear": "warning"}


class Notifier:
    def __init__(self, settings: Settings, transport: httpx.BaseTransport | None = None):
        self.settings = settings
        self._client = httpx.Client(transport=transport, timeout=10)

    def send(self, kind: str, task_id: int, title: str) -> bool:
        if not self.settings.ntfy_topic:
            return False
        url = f"{self.settings.ntfy_base_url.rstrip('/')}/{self.settings.ntfy_topic}"
        headers = {"Title": title, "Click": f"{self.settings.public_base_url}/tasks/{task_id}",
                   "Tags": TAGS.get(kind, "bell")}
        try:
            r = self._client.post(url, content=f"Task #{task_id}", headers=headers)
            r.raise_for_status()
            return True
        except httpx.HTTPError as exc:
            log.warning("ntfy failed: %s", exc)
            return False
