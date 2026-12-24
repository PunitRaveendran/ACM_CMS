import csv
import io
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import policies
from ..core.db import get_db
from ..core.security import hash_password
from ..deps import get_current_user, require_account_admin, require_officer
from ..enums import AccountStatus, GlobalRole, MembershipStatus, ReviewStatus, TaskStatus
from ..models import AuditLog, Sig, SigMembership, Submission, Task, User
from ..schemas import AdminCreateUserIn, ChairTransferIn, ResetPasswordIn
from ..serializers import audit_out, user_out
from ..services.audit import audit, notify

router = APIRouter(tags=["admin"])


@router.get("/stats")
def stats(db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    """Overview numbers per SIG: officers see all SIGs, leads their own."""
    sigs = db.scalars(select(Sig).order_by(Sig.name)).all()
    if not policies.is_officer(me):
        led = policies.led_sig_ids(db, me)
        if not led:
            raise HTTPException(403, "Leads and officers only")
        sigs = [s for s in sigs if s.id in led]
    now = datetime.now(timezone.utc)
    out = []
    for s in sigs:
        def count(*where):
            return db.scalar(select(func.count(Task.id)).where(Task.sig_id == s.id, *where)) or 0
        out.append({
            "sig_id": s.id, "sig_name": s.name,
            "members": db.scalar(select(func.count(SigMembership.id)).where(
                SigMembership.sig_id == s.id, SigMembership.status == MembershipStatus.APPROVED)) or 0,
            "pending_requests": db.scalar(select(func.count(SigMembership.id)).where(
                SigMembership.sig_id == s.id, SigMembership.status == MembershipStatus.PENDING)) or 0,
            "tasks_total": count(), "tasks_done": count(Task.status == TaskStatus.DONE),
            "tasks_overdue": count(Task.status.not_in((TaskStatus.DONE, TaskStatus.SUBMITTED)), Task.due_at < now),
            "awaiting_review": db.scalar(select(func.count(Submission.id)).join(Task, Task.id == Submission.task_id)
                                         .where(Task.sig_id == s.id, Submission.review_status == ReviewStatus.PENDING)) or 0,
        })
    result = {"sigs": out}
    if policies.is_officer(me):
        result["active_users"] = db.scalar(select(func.count(User.id)).where(User.status == AccountStatus.ACTIVE)) or 0
    return result


@router.get("/admin/roster.csv")
def roster_csv(db: Session = Depends(get_db), me: User = Depends(require_officer)):
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["name", "email", "roll_number", "club_role", "status", "semester", "sigs"])
    for u in db.scalars(select(User).order_by(User.full_name)):
        sigs = "; ".join(f"{m.sig.name} ({m.role.value})" for m in u.memberships
                         if m.status == MembershipStatus.APPROVED)
        w.writerow([u.full_name, u.email, u.roll_number or "", u.global_role.value, u.status.value,
                    u.semester or "", sigs])
    audit(db, me.id, "roster.exported", "club")
    db.commit()
    return Response(buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="acm-roster.csv"'})


@router.get("/admin/accounts")
def accounts(db: Session = Depends(get_db), me: User = Depends(require_account_admin)):
    """Account list for technical admin. Deliberately has no tasks, progress or submissions."""
    return [{"id": u.id, "full_name": u.full_name, "email": u.email, "global_role": u.global_role,
             "status": u.status, "last_login_at": u.last_login_at}
            for u in db.scalars(select(User).order_by(User.full_name))]


@router.post("/admin/users", status_code=201)
def create_account(body: AdminCreateUserIn, db: Session = Depends(get_db), me: User = Depends(require_account_admin)):
    if body.global_role != GlobalRole.MEMBER and me.global_role != GlobalRole.CHAIRPERSON:
        raise HTTPException(403, "Only the Chairperson can create an account with a club position")
    if body.global_role == GlobalRole.CHAIRPERSON:
        raise HTTPException(400, "Use the Chairperson hand-over for that seat")
    u = User(full_name=body.full_name.strip(), email=body.email.lower(),
             roll_number=(body.roll_number or "").strip().upper() or None, semester=body.semester,
             password_hash=hash_password(body.password), global_role=body.global_role,
             must_change_password=True)
    db.add(u)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That email, roll number or office is already taken")
    audit(db, me.id, "user.created", "user", u.id, name=u.full_name, role=u.global_role.value)
    db.commit()
    return user_out(u)


@router.post("/admin/users/{user_id}/reset-password")
def reset_password(user_id: uuid.UUID, body: ResetPasswordIn, db: Session = Depends(get_db),
                   me: User = Depends(require_account_admin)):
    u = db.get(User, user_id)
    if not u or u.status == AccountStatus.REMOVED:
        raise HTTPException(404, "User not found")
    if u.global_role == GlobalRole.CHAIRPERSON and me.id != u.id:
        raise HTTPException(403, "Only the Chairperson can reset their own password")
    u.password_hash = hash_password(body.password)
    u.must_change_password = u.id != me.id          # a temporary password someone else chose
    audit(db, me.id, "user.password_reset", "user", u.id)
    db.commit()
    return {"ok": True}


@router.post("/admin/chair-transfer")
def chair_transfer(body: ChairTransferIn, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    """The caller comes from the login token, never from the request body."""
    if me.global_role != GlobalRole.CHAIRPERSON:
        raise HTTPException(403, "Only the Chairperson can hand over the seat")
    s = db.get(User, body.successor_id)
    if not s or s.status != AccountStatus.ACTIVE or s.id == me.id:
        raise HTTPException(400, "Pick a different, active member as successor")
    me.global_role = GlobalRole.MEMBER
    db.flush()                              # free the single seat before taking it
    prev = s.global_role
    s.global_role = GlobalRole.CHAIRPERSON
    audit(db, me.id, "chair.transferred", "user", s.id, from_user=me.full_name, to_user=s.full_name,
          successor_previous_role=prev.value)
    notify(db, s.id, "You are now the Chairperson", "info")
    db.commit()
    return {"ok": True, "new_chair": s.full_name}


@router.get("/audit")
def audit_log(limit: int = Query(100, le=500), offset: int = 0, db: Session = Depends(get_db),
              me: User = Depends(require_officer)):
    rows = db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(limit).offset(offset)).unique()
    return [audit_out(a) for a in rows]
