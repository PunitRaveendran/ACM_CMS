import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import policies
from ..core.db import get_db
from ..deps import get_current_user, require_officer
from ..enums import AccountStatus, GlobalRole, SigRole
from ..models import SigMembership, Topic, TopicProgress, User
from ..schemas import UserPatch
from ..serializers import user_out
from ..services.audit import audit

router = APIRouter(tags=["users"])


@router.get("/users")
def list_users(sig_id: uuid.UUID | None = None, status: AccountStatus | None = None, q: str | None = None,
               db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    """Scoped by role: members see only themselves, leads their SIG, officers everyone."""
    visible = policies.visible_user_ids(db, me)
    stmt = select(User).where(User.id.in_(visible)).order_by(User.full_name)
    if status:
        stmt = stmt.where(User.status == status)
    if q:
        like = f"%{q}%"
        stmt = stmt.where(or_(User.full_name.ilike(like), User.email.ilike(like), User.roll_number.ilike(like)))
    if sig_id:
        stmt = stmt.where(User.id.in_(select(SigMembership.user_id).where(SigMembership.sig_id == sig_id)))
    return [user_out(u) for u in db.scalars(stmt).unique()]


@router.get("/users/{user_id}")
def get_user(user_id: uuid.UUID, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    target = db.get(User, user_id)
    if not target or not policies.can_view_user(db, me, target.id):
        raise HTTPException(404, "User not found")
    return user_out(target)


@router.get("/users/{user_id}/topic-progress")
def user_topic_progress(user_id: uuid.UUID, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    target = db.get(User, user_id)
    if not target or not policies.can_view_user(db, me, target.id):
        raise HTTPException(404, "User not found")
    rows = db.scalars(select(TopicProgress).where(TopicProgress.user_id == target.id))
    return [{"topic_id": r.topic_id, "state": r.state, "updated_at": r.updated_at} for r in rows]


@router.patch("/users/{user_id}")
def patch_user(user_id: uuid.UUID, body: UserPatch, db: Session = Depends(get_db),
               me: User = Depends(require_officer)):
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    patch = body.model_dump(exclude_unset=True)
    before = {k: getattr(target, k) for k in patch}
    if "global_role" in patch and patch["global_role"] != target.global_role:
        if me.global_role != GlobalRole.CHAIRPERSON:
            raise HTTPException(403, "Only the Chairperson assigns club positions")
        if patch["global_role"] == GlobalRole.CHAIRPERSON or target.global_role == GlobalRole.CHAIRPERSON:
            raise HTTPException(400, "Use the Chairperson hand-over to change who holds that seat")
        if patch["global_role"] == GlobalRole.VICE_CHAIR:
            n = len(db.scalars(select(User.id).where(User.global_role == GlobalRole.VICE_CHAIR,
                                                     User.status != AccountStatus.REMOVED)).all())
            if n >= 2:
                raise HTTPException(409, "There are already two Vice-Chairpersons")
    if patch.get("status") == AccountStatus.REMOVED:
        raise HTTPException(400, "Use DELETE /users/{id} to remove a member")
    if target.status == AccountStatus.REMOVED:
        raise HTTPException(400, "This member has been removed")
    if target.global_role == GlobalRole.CHAIRPERSON and patch.get("status") not in (None, AccountStatus.ACTIVE):
        raise HTTPException(400, "Hand over the Chairperson seat before changing this status")
    for k, v in patch.items():
        setattr(target, k, v)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That office is already held by someone else")
    audit(db, me.id, "user.updated", "user", target.id,
          before={k: getattr(v, "value", v) for k, v in before.items()},
          after={k: getattr(v, "value", v) for k, v in patch.items()})
    db.commit()
    return user_out(target)


@router.delete("/users/{user_id}")
def remove_user(user_id: uuid.UUID, db: Session = Depends(get_db), me: User = Depends(require_officer)):
    """Soft delete: history, tasks and submissions stay. Frees any Lead / Co-Lead seat."""
    target = db.get(User, user_id)
    if not target or target.status == AccountStatus.REMOVED:
        raise HTTPException(404, "User not found")
    if target.id == me.id:
        raise HTTPException(400, "You cannot remove yourself")
    if target.global_role == GlobalRole.CHAIRPERSON:
        raise HTTPException(400, "Hand over the Chairperson seat before removing this member")
    freed = []
    for m in target.memberships:
        if m.role != SigRole.MEMBER:
            freed.append({"sig_id": str(m.sig_id), "role": m.role.value})
            m.role = SigRole.MEMBER
    previous = {"global_role": target.global_role.value, "status": target.status.value}
    target.status = AccountStatus.REMOVED
    target.global_role = GlobalRole.MEMBER
    target.removed_at = datetime.now(timezone.utc)
    target.removed_by = me.id
    audit(db, me.id, "member.removed", "user", target.id, name=target.full_name, previous=previous,
          freed_seats=freed)
    db.commit()
    return {"ok": True}
