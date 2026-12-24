import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import policies
from ..core.db import get_db
from ..deps import get_current_user, require_chair, require_officer
from ..enums import AccountStatus, GlobalRole, MembershipStatus, SigRole, TaskStatus
from ..models import Sig, SigMembership, Task, User
from ..schemas import MembershipCreate, MembershipPatch
from ..serializers import user_out
from ..services.audit import audit, notify

router = APIRouter(tags=["sigs"])


def _approved(db: Session, sig_id):
    return db.scalars(select(SigMembership).where(
        SigMembership.sig_id == sig_id, SigMembership.status == MembershipStatus.APPROVED)).all()


@router.get("/sigs")
def list_sigs(db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    mine = {m.sig_id: m for m in me.memberships}
    out = []
    for s in db.scalars(select(Sig).order_by(Sig.name)):
        members = _approved(db, s.id)
        lead = next((m.user.full_name for m in members if m.role == SigRole.LEAD), None)
        co = next((m.user.full_name for m in members if m.role == SigRole.CO_LEAD), None)
        my = mine.get(s.id)
        out.append({"id": s.id, "name": s.name, "domain": s.domain, "description": s.description,
                    "color": s.color, "member_count": len(members), "lead_name": lead,
                    "co_lead_name": co, "my_status": my.status if my else None,
                    "my_role": my.role if my else None})
    return out


@router.get("/sigs/{sig_id}/members")
def sig_members(sig_id: uuid.UUID, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    """Lead / Co-Lead of this SIG, or an officer. Includes a work summary per member."""
    if not policies.can_manage_sig(db, me, sig_id):
        raise HTTPException(403, "Only this SIG's Lead, Co-Lead or an officer can see its members")
    now = datetime.now(timezone.utc)
    out = []
    for m in _approved(db, sig_id):
        u = m.user
        if u.status == AccountStatus.REMOVED:
            continue
        counts = db.execute(select(
            func.count(Task.id),
            func.count(Task.id).filter(Task.status == TaskStatus.DONE),
            func.count(Task.id).filter(Task.status != TaskStatus.DONE, Task.due_at < now),
            func.coalesce(func.avg(Task.progress), 0),
        ).where(Task.assignee_id == u.id, Task.sig_id == sig_id)).one()
        d = user_out(u, with_memberships=False)
        d.update({"membership_id": m.id, "sig_role": m.role, "tasks_total": counts[0],
                  "tasks_done": counts[1], "tasks_overdue": counts[2],
                  "avg_progress": round(float(counts[3]))})
        out.append(d)
    out.sort(key=lambda d: (d["sig_role"] == SigRole.MEMBER, d["full_name"]))
    return out


@router.post("/sigs/{sig_id}/join", status_code=201)
def join_sig(sig_id: uuid.UUID, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    sig = db.get(Sig, sig_id)
    if not sig:
        raise HTTPException(404, "SIG not found")
    active = db.scalar(select(SigMembership).where(
        SigMembership.user_id == me.id, SigMembership.status.in_((MembershipStatus.PENDING, MembershipStatus.APPROVED))))
    if active:
        if active.sig_id == sig_id:
            raise HTTPException(409, "You already belong to, or have requested, this SIG")
        word = "belong to" if active.status == MembershipStatus.APPROVED else "have a pending request for"
        raise HTTPException(409, f"You already {word} {active.sig.name}. A member joins one SIG at a time.")
    m = db.scalar(select(SigMembership).where(SigMembership.user_id == me.id, SigMembership.sig_id == sig_id))
    if m:
        m.status, m.decided_by, m.decided_at = MembershipStatus.PENDING, None, None
        m.requested_at = datetime.now(timezone.utc)
    else:
        m = SigMembership(user_id=me.id, sig_id=sig_id, role=SigRole.MEMBER, status=MembershipStatus.PENDING)
        db.add(m)
    db.flush()
    for lead_id in db.scalars(select(SigMembership.user_id).where(
            SigMembership.sig_id == sig_id, SigMembership.status == MembershipStatus.APPROVED,
            SigMembership.role.in_(policies.LEAD_ROLES))):
        notify(db, lead_id, f"{me.full_name} asked to join {sig.name}", "membership")
    audit(db, me.id, "membership.requested", "sig", sig_id)
    db.commit()
    return {"id": m.id, "status": m.status}


@router.get("/membership-requests")
def membership_requests(db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    stmt = select(SigMembership).where(SigMembership.status == MembershipStatus.PENDING)
    if not policies.is_officer(me):
        stmt = stmt.where(SigMembership.sig_id.in_(policies.led_sig_ids(db, me) or {uuid.uuid4()}))
    rows = db.scalars(stmt.order_by(SigMembership.requested_at)).all()
    return [{"id": m.id, "user_id": m.user_id, "full_name": m.user.full_name, "email": m.user.email,
             "roll_number": m.user.roll_number, "semester": m.user.semester,
             "sig_id": m.sig_id, "sig_name": m.sig.name, "requested_at": m.requested_at} for m in rows]


def _decide(db: Session, me: User, req_id: uuid.UUID, status: MembershipStatus):
    m = db.get(SigMembership, req_id)
    if not m or m.status != MembershipStatus.PENDING:
        raise HTTPException(404, "Request not found")
    if not policies.can_manage_sig(db, me, m.sig_id):
        raise HTTPException(403, "Only this SIG's Lead, Co-Lead or an officer can decide")
    m.status, m.decided_by, m.decided_at = status, me.id, datetime.now(timezone.utc)
    word = "approved" if status == MembershipStatus.APPROVED else "declined"
    notify(db, m.user_id, f"Your request to join {m.sig.name} was {word}", "membership")
    audit(db, me.id, f"membership.{word}", "user", m.user_id, sig=m.sig.name)
    db.commit()
    return {"id": m.id, "status": m.status}


@router.post("/membership-requests/{req_id}/approve")
def approve(req_id: uuid.UUID, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    return _decide(db, me, req_id, MembershipStatus.APPROVED)


@router.post("/membership-requests/{req_id}/reject")
def reject(req_id: uuid.UUID, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    return _decide(db, me, req_id, MembershipStatus.REJECTED)


@router.post("/memberships", status_code=201)
def add_membership(body: MembershipCreate, db: Session = Depends(get_db), me: User = Depends(require_officer)):
    """Officer adds someone straight into a SIG. Making them Lead / Co-Lead is the Chairperson's call."""
    if body.role != SigRole.MEMBER and me.global_role != GlobalRole.CHAIRPERSON:
        raise HTTPException(403, "Only the Chairperson assigns SIG Leads and Co-Leads")
    user, sig = db.get(User, body.user_id), db.get(Sig, body.sig_id)
    if not user or user.status == AccountStatus.REMOVED or not sig:
        raise HTTPException(404, "User or SIG not found")
    other = db.scalar(select(SigMembership).where(
        SigMembership.user_id == user.id, SigMembership.sig_id != sig.id,
        SigMembership.status.in_((MembershipStatus.PENDING, MembershipStatus.APPROVED))))
    if other:
        raise HTTPException(409, f"{user.full_name} is already in {other.sig.name}. Remove them from it first.")
    m = db.scalar(select(SigMembership).where(SigMembership.user_id == user.id, SigMembership.sig_id == sig.id))
    if not m:
        m = SigMembership(user_id=user.id, sig_id=sig.id)
        db.add(m)
    m.role, m.status = body.role, MembershipStatus.APPROVED
    m.decided_by, m.decided_at = me.id, datetime.now(timezone.utc)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, f"{sig.name} already has a {body.role.value.replace('_', '-').title()}")
    notify(db, user.id, f"You were added to {sig.name} as {body.role.value.replace('_', ' ').title()}", "membership")
    audit(db, me.id, "membership.added", "user", user.id, sig=sig.name, role=body.role.value)
    db.commit()
    return {"id": m.id, "role": m.role, "status": m.status}


@router.patch("/memberships/{membership_id}")
def set_sig_role(membership_id: uuid.UUID, body: MembershipPatch, db: Session = Depends(get_db),
                 me: User = Depends(require_chair)):
    m = db.get(SigMembership, membership_id)
    if not m or m.status != MembershipStatus.APPROVED:
        raise HTTPException(404, "Membership not found")
    old = m.role
    m.role = body.role
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, f"{m.sig.name} already has a {body.role.value.replace('_', '-').title()}")
    audit(db, me.id, "role.changed", "user", m.user_id, sig=m.sig.name, before=old.value, after=body.role.value)
    db.commit()
    return {"id": m.id, "role": m.role}


@router.delete("/memberships/{membership_id}")
def remove_membership(membership_id: uuid.UUID, db: Session = Depends(get_db),
                      me: User = Depends(get_current_user)):
    m = db.get(SigMembership, membership_id)
    if not m:
        raise HTTPException(404, "Membership not found")
    if not policies.can_manage_sig(db, me, m.sig_id):
        raise HTTPException(403, "Only this SIG's Lead, Co-Lead or an officer can do that")
    if m.role in policies.LEAD_ROLES and not policies.is_officer(me):
        raise HTTPException(403, "Only an officer can remove a Lead or Co-Lead")
    audit(db, me.id, "membership.removed", "user", m.user_id, sig=m.sig.name)
    db.delete(m)
    db.commit()
    return {"ok": True}
