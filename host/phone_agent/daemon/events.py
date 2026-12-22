"""Single-event-loop fanout. A slow UI cannot hold a lease or stall the model."""

import base64
from asyncio import Queue
from contextlib import contextmanager

from ..device.controller import Observation
from ..device.som import format_semantic_tree


def viewport_data(observation: Observation) -> dict:
    obs = observation.result

    def encode(data: bytes | None):
        return base64.b64encode(data).decode("ascii") if data else None

    return {
        "snapshot_id": obs.snapshot_id,
        "package_name": obs.package_name,
        "activity_name": obs.activity_name,
        "screen": obs.screen.model_dump(),
        "tree_hash": obs.tree_hash,
        "tree_text": format_semantic_tree(obs),
        "node_count": len(obs.nodes),
        "raw_base64": encode(observation.raw_jpeg),
        "som_base64": encode(observation.som_jpeg),
    }


class EventBus:
    def __init__(self, capacity: int = 128):
        if capacity <= 0:
            raise ValueError("Event queue capacity must be positive")
        self._capacity = capacity
        self._subscribers: set[Queue] = set()
        self.latest_viewport: dict | None = None

    @contextmanager
    def subscribe(self):
        queue = Queue(self._capacity)
        self._subscribers.add(queue)
        try:
            yield queue
        finally:
            self._subscribers.remove(queue)

    def clear_viewport(self) -> None:
        self.latest_viewport = None
        self.publish("viewport", None)

    def publish(self, event_type: str, data: dict | None) -> None:
        event = {"type": event_type, "data": data}
        for queue in self._subscribers:
            if queue.full():
                queue.get_nowait()
            queue.put_nowait(event)

    def viewport(self, observation: Observation) -> dict:
        self.latest_viewport = viewport_data(observation)
        self.publish("viewport", self.latest_viewport)
        return self.latest_viewport
