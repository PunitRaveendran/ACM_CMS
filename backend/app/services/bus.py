import asyncio
import json
import uuid
from collections import defaultdict
from typing import Any


class EventBus:
    """In-memory pub/sub broker for user-targeted Server-Sent Events (SSE)."""

    def __init__(self):
        self._subscribers: dict[uuid.UUID, set[asyncio.Queue]] = defaultdict(set)
        self._loop: asyncio.AbstractEventLoop | None = None

    def set_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def subscribe(self, user_id: uuid.UUID) -> asyncio.Queue:
        try:
            self._loop = asyncio.get_running_loop()
        except RuntimeError:
            pass
        q: asyncio.Queue = asyncio.Queue(maxsize=50)
        self._subscribers[user_id].add(q)
        return q

    def unsubscribe(self, user_id: uuid.UUID, q: asyncio.Queue) -> None:
        if user_id in self._subscribers:
            self._subscribers[user_id].discard(q)
            if not self._subscribers[user_id]:
                del self._subscribers[user_id]

    @staticmethod
    def _enqueue(q: asyncio.Queue, payload: dict[str, Any]) -> None:
        try:
            q.put_nowait(payload)
        except asyncio.QueueFull:
            pass

    def publish(self, user_id: uuid.UUID, event: str, data: Any) -> None:
        if user_id not in self._subscribers:
            return
        payload = {"event": event, "data": data}
        loop = self._loop
        for q in list(self._subscribers[user_id]):
            if loop and not loop.is_closed():
                loop.call_soon_threadsafe(self._enqueue, q, payload)
            else:
                self._enqueue(q, payload)


bus = EventBus()

