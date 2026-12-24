import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .. import policies
from ..core.db import get_db
from ..deps import get_current_user
from ..models import CalendarEvent, Task, User
from ..schemas import EventIn, EventPatch
from ..serializers import event_out
from ..services.audit import audit

router = APIRouter(tags=["calendar"])


def _visible_event(db: Session, me: User, e: CalendarEvent) -> bool:
    return (e.sig_id is None or policies.is_officer(me)
            or e.sig_id in policies.member_sig_ids(db, me))


def _can_edit_event(db: Session, me: User, e: CalendarEvent) -> bool:
    if policies.is_officer(me) or e.created_by == me.id:
        return True
    return e.sig_id is not None and policies.leads_sig(db, me, e.sig_id)


@router.get("/calendar")
def calendar(start: datetime | None = None, end: datetime | None = None, sig_id: uuid.UUID | None = None,
             mine: bool = False, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    """Task deadlines (scoped by role) plus club / SIG events, in one list."""
    start = start or datetime.now(timezone.utc) - timedelta(days=31)
    end = end or datetime.now(timezone.utc) + timedelta(days=62)
    visible = policies.visible_user_ids(db, me)
    t_stmt = select(Task).where(Task.due_at >= start, Task.due_at <= end,
                                or_(Task.assignee_id.in_(visible), Task.created_by == me.id))
    if mine:
        t_stmt = t_stmt.where(Task.assignee_id == me.id)
    if sig_id:
        t_stmt = t_stmt.where(Task.sig_id == sig_id)
    items = [{"kind": "task", "id": t.id, "title": t.title, "start": t.due_at, "end": None,
              "sig_id": t.sig_id, "sig_name": t.sig.name, "status": t.status, "priority": t.priority,
              "assignee_id": t.assignee_id, "assignee_name": t.assignee.full_name,
              "mine": t.assignee_id == me.id} for t in db.scalars(t_stmt).unique()]
    e_stmt = select(CalendarEvent).where(CalendarEvent.starts_at >= start, CalendarEvent.starts_at <= end)
    if sig_id:
        e_stmt = e_stmt.where(or_(CalendarEvent.sig_id == sig_id, CalendarEvent.sig_id.is_(None)))
    for e in db.scalars(e_stmt):
        if _visible_event(db, me, e):
            items.append({"kind": "event", "id": e.id, "title": e.title, "start": e.starts_at,
                          "end": e.ends_at, "sig_id": e.sig_id, "event_type": e.event_type,
                          "description": e.description,
                          "can_edit": _can_edit_event(db, me, e)})
    items.sort(key=lambda i: i["start"])
    return items


@router.post("/events", status_code=201)
def create_event(body: EventIn, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    if body.sig_id is None:
        if not policies.is_officer(me):
            raise HTTPException(403, "Only officers can add club-wide events")
    elif not policies.can_manage_sig(db, me, body.sig_id):
        raise HTTPException(403, "Only this SIG's Lead, Co-Lead or an officer can add its events")
    if body.ends_at and body.ends_at < body.starts_at:
        raise HTTPException(400, "An event can't end before it starts")
    e = CalendarEvent(sig_id=body.sig_id, title=body.title.strip(), description=body.description,
                      event_type=body.event_type, starts_at=body.starts_at, ends_at=body.ends_at,
                      created_by=me.id)
    db.add(e)
    db.flush()
    audit(db, me.id, "event.created", "event", e.id, title=e.title)
    db.commit()
    return event_out(e)


@router.patch("/events/{event_id}")
def update_event(event_id: uuid.UUID, body: EventPatch, db: Session = Depends(get_db),
                 me: User = Depends(get_current_user)):
    e = db.get(CalendarEvent, event_id)
    if not e or not _visible_event(db, me, e):
        raise HTTPException(404, "Event not found")
    if not _can_edit_event(db, me, e):
        raise HTTPException(403, "You cannot edit this event")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(e, k, v)
    if e.ends_at and e.ends_at < e.starts_at:
        raise HTTPException(400, "An event can't end before it starts")
    db.commit()
    return event_out(e)


@router.delete("/events/{event_id}")
def delete_event(event_id: uuid.UUID, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    e = db.get(CalendarEvent, event_id)
    if not e or not _visible_event(db, me, e):
        raise HTTPException(404, "Event not found")
    if not _can_edit_event(db, me, e):
        raise HTTPException(403, "You cannot delete this event")
    db.delete(e)
    db.commit()
    return {"ok": True}
