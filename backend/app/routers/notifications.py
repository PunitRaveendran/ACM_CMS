import asyncio
import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from ..core.db import get_db
from ..deps import get_current_user
from ..models import Notification, User
from ..schemas import ReadIn
from ..serializers import notification_out
from ..services.bus import bus

router = APIRouter(tags=["notifications"])


@router.get("/notifications")
def list_notifications(db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    rows = db.scalars(select(Notification).where(Notification.user_id == me.id)
                      .order_by(Notification.created_at.desc()).limit(100)).all()
    return {"unread": sum(1 for n in rows if n.read_at is None), "items": [notification_out(n) for n in rows]}


@router.get("/notifications/stream")
async def stream_notifications(request: Request, me: User = Depends(get_current_user)):
    """Server-Sent Events (SSE) stream for real-time notification updates."""
    queue = bus.subscribe(me.id)

    async def event_generator():
        try:
            yield "event: connected\ndata: {}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=20.0)
                    yield f"event: {msg.get('event', 'message')}\ndata: {json.dumps(msg.get('data', {}))}\n\n"
                except asyncio.TimeoutError:
                    yield "event: ping\ndata: {}\n\n"
        finally:
            bus.unsubscribe(me.id, queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/notifications/read")
def mark_read(body: ReadIn, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    stmt = update(Notification).where(Notification.user_id == me.id, Notification.read_at.is_(None))
    if not body.all:
        stmt = stmt.where(Notification.id.in_(body.ids))
    db.execute(stmt.values(read_at=datetime.now(timezone.utc)))
    db.commit()
    return {"ok": True}
