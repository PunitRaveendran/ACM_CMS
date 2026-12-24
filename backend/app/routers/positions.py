"""Applying for a title. A member applies; only the Chairperson decides."""
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import policies
from ..core.db import get_db
from ..deps import get_current_user, require_chair
from ..enums import (AccountStatus, GlobalRole, MembershipStatus, PositionKind, SigRole)
from ..models import PositionRequest, Sig, SigMembership, User
from ..schemas import PositionDecisionIn, PositionRequestIn
from ..services.audit import audit, notify

router = APIRouter(tags=["positions"])

CLUB = {  # position -> (global role, how many people can hold it)
    PositionKind.VICE_CHAIR: (GlobalRole.VICE_CHAIR, 2),
    PositionKind.SECRETARY: (GlobalRole.SECRETARY, 1),
    PositionKind.TREASURER: (GlobalRole.TREASURER, 1),
    PositionKind.WEBMASTER: (GlobalRole.WEBMASTER, None),
}
SIG_ROLE = {PositionKind.SIG_LEAD: SigRole.LEAD, PositionKind.SIG_CO_LEAD: SigRole.CO_LEAD}
LABEL = {PositionKind.SIG_LEAD: "SIG Lead", PositionKind.SIG_CO_LEAD: "SIG Co-Lead", PositionKind.VICE_CHAIR: "Vice-Chairperson",
         PositionKind.SECRETARY: "Secretary", PositionKind.TREASURER: "Treasurer", PositionKind.WEBMASTER: "Webmaster"}


def _club_holders(db: Session, role: GlobalRole, exclude: uuid.UUID | None = None) -> list[User]:
    stmt = select(User).where(User.global_role == role, User.status != AccountStatus.REMOVED)
    if exclude:
        stmt = stmt.where(User.id != exclude)
    return list(db.scalars(stmt))


def _sig_holders(db: Session, sig_id: uuid.UUID, role: SigRole, exclude: uuid.UUID | None = None) -> list[SigMembership]:
    stmt = select(SigMembership).where(SigMembership.sig_id == sig_id, SigMembership.role == role,
                                       SigMembership.status == MembershipStatus.APPROVED)
    if exclude:
        stmt = stmt.where(SigMembership.user_id != exclude)
    return list(db.scalars(stmt))


def _holders(db: Session, r: PositionRequest) -> list[str]:
    if r.position in SIG_ROLE:
        return [m.user.full_name for m in _sig_holders(db, r.sig_id, SIG_ROLE[r.position], r.user_id)]
    return [u.full_name for u in _club_holders(db, CLUB[r.position][0], r.user_id)]


def req_out(db: Session, r: PositionRequest, with_holders: bool = False) -> dict:
    d = {"id": r.id, "user_id": r.user_id, "full_name": r.user.full_name, "email": r.user.email,
         "roll_number": r.user.roll_number, "position": r.position, "label": LABEL[r.position],
         "sig_id": r.sig_id, "sig_name": r.sig.name if r.sig else None, "reason": r.reason,
         "status": r.status, "requested_at": r.requested_at, "decided_at": r.decided_at,
         "decision_note": r.decision_note}
    if with_holders:
        held = _holders(db, r)
        cap = 1 if r.position in SIG_ROLE else CLUB[r.position][1]
        d["current_holders"] = held
        d["seat_full"] = cap is not None and len(held) >= cap
    return d


@router.get("/positions/open")
def open_positions(db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    mine = next((m for m in me.memberships if m.status == MembershipStatus.APPROVED), None)
    club = [{"position": k, "label": LABEL[k], "capacity": cap,
             "holders": [u.full_name for u in _club_holders(db, role)]} for k, (role, cap) in CLUB.items()]
    sigs = []
    for s in db.scalars(select(Sig).order_by(Sig.name)):
        lead = _sig_holders(db, s.id, SigRole.LEAD)
        co = _sig_holders(db, s.id, SigRole.CO_LEAD)
        sigs.append({"sig_id": s.id, "sig_name": s.name, "lead": lead[0].user.full_name if lead else None,
                     "co_lead": co[0].user.full_name if co else None,
                     "is_my_sig": bool(mine and mine.sig_id == s.id)})
    return {"club": club, "sigs": sigs}


@router.post("/position-requests", status_code=201)
def apply(body: PositionRequestIn, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    pos = body.position
    if pos in SIG_ROLE:
        if body.sig_id is None:
            raise HTTPException(400, "Choose a SIG")
        m = next((x for x in me.memberships if x.sig_id == body.sig_id and x.status == MembershipStatus.APPROVED), None)
        if not m:
            raise HTTPException(403, "You can only apply for a title in a SIG you belong to")
        if m.role == SIG_ROLE[pos]:
            raise HTTPException(409, f"You are already {LABEL[pos]} of this SIG")
    else:
        if body.sig_id is not None:
            raise HTTPException(400, "Club positions are not tied to a SIG")
        if me.global_role == CLUB[pos][0]:
            raise HTTPException(409, f"You are already {LABEL[pos]}")
        if me.global_role != GlobalRole.MEMBER:
            raise HTTPException(409, f"You already hold the position of {me.global_role.value.replace('_', ' ').title()}")
    r = PositionRequest(user_id=me.id, position=pos, sig_id=body.sig_id, reason=body.reason.strip())
    db.add(r)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "You already have a pending application for this position")
    for chair in db.scalars(select(User).where(User.global_role == GlobalRole.CHAIRPERSON,
                                               User.status == AccountStatus.ACTIVE)):
        notify(db, chair.id, f"{me.full_name} applied to be {LABEL[pos]}", "position")
    audit(db, me.id, "position.requested", "user", me.id, position=pos.value)
    db.commit()
    db.refresh(r)
    return req_out(db, r)


@router.get("/me/position-requests")
def my_requests(db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    rows = db.scalars(select(PositionRequest).where(PositionRequest.user_id == me.id)
                      .order_by(PositionRequest.requested_at.desc())).unique()
    return [req_out(db, r) for r in rows]


@router.delete("/position-requests/{req_id}")
def withdraw(req_id: uuid.UUID, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    r = db.get(PositionRequest, req_id)
    if not r or r.user_id != me.id or r.status != MembershipStatus.PENDING:
        raise HTTPException(404, "Application not found")
    db.delete(r)
    db.commit()
    return {"ok": True}


@router.get("/position-requests")
def list_requests(status: MembershipStatus = MembershipStatus.PENDING, db: Session = Depends(get_db),
                  me: User = Depends(require_chair)):
    rows = db.scalars(select(PositionRequest).where(PositionRequest.status == status)
                      .order_by(PositionRequest.requested_at)).unique()
    return [req_out(db, r, with_holders=True) for r in rows]


def _pending(db: Session, req_id: uuid.UUID) -> PositionRequest:
    r = db.get(PositionRequest, req_id)
    if not r or r.status != MembershipStatus.PENDING:
        raise HTTPException(404, "Application not found")
    return r


@router.post("/position-requests/{req_id}/approve")
def approve(req_id: uuid.UUID, body: PositionDecisionIn, db: Session = Depends(get_db), me: User = Depends(require_chair)):
    r = _pending(db, req_id)
    user = r.user
    if user.status != AccountStatus.ACTIVE:
        raise HTTPException(409, "This person's account is not active")
    pos = r.position
    if pos in SIG_ROLE:
        m = next((x for x in user.memberships if x.sig_id == r.sig_id and x.status == MembershipStatus.APPROVED), None)
        if not m:
            raise HTTPException(409, "They are no longer a member of this SIG")
        holders = _sig_holders(db, r.sig_id, SIG_ROLE[pos], user.id)
        if holders and not body.replace:
            raise HTTPException(409, f"{LABEL[pos]} of {r.sig.name} is held by {holders[0].user.full_name}. Approve with 'replace' to move them back to Member.")
        for h in holders:
            h.role = SigRole.MEMBER
            audit(db, me.id, "role.changed", "user", h.user_id, sig=r.sig.name, before=SIG_ROLE[pos].value, after="MEMBER")
        db.flush()
        m.role = SIG_ROLE[pos]
    else:
        role, cap = CLUB[pos]
        if user.global_role not in (GlobalRole.MEMBER, role):
            raise HTTPException(409, f"{user.full_name} already holds another position. Change it first.")
        holders = _club_holders(db, role, user.id)
        if cap is not None and len(holders) >= cap:
            if cap > 1 or not body.replace:
                raise HTTPException(409, f"{LABEL[pos]} seats are full ({', '.join(h.full_name for h in holders)})."
                                    + (" Approve with 'replace' to move them back to Member." if cap == 1 else " Change one of them in the roster first."))
            for h in holders:
                h.global_role = GlobalRole.MEMBER
                audit(db, me.id, "role.changed", "user", h.id, before=role.value, after="MEMBER")
            db.flush()
        user.global_role = role
    r.status, r.decided_by, r.decided_at, r.decision_note = MembershipStatus.APPROVED, me.id, datetime.now(timezone.utc), body.note.strip() or None
    where = f" of {r.sig.name}" if r.sig else ""
    notify(db, user.id, f"You are now {LABEL[pos]}{where}", "position")
    audit(db, me.id, "position.approved", "user", user.id, position=pos.value, sig=r.sig.name if r.sig else None)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That seat is already taken")
    return req_out(db, r)


@router.post("/position-requests/{req_id}/reject")
def reject(req_id: uuid.UUID, body: PositionDecisionIn, db: Session = Depends(get_db), me: User = Depends(require_chair)):
    r = _pending(db, req_id)
    r.status, r.decided_by, r.decided_at, r.decision_note = MembershipStatus.REJECTED, me.id, datetime.now(timezone.utc), body.note.strip() or None
    notify(db, r.user_id, f"Your application for {LABEL[r.position]} was declined" + (f": {r.decision_note}" if r.decision_note else ""), "position")
    audit(db, me.id, "position.rejected", "user", r.user_id, position=r.position.value)
    db.commit()
    return req_out(db, r)
