"""Single place for 'who can see / manage what'. Generalises TaskForge's managedUserIds / canView /
canManage / canWork to the club's officer + SIG-lead hierarchy. Every router goes through these."""
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from .enums import AccountStatus, GlobalRole, MembershipStatus, SigRole
from .models import SigMembership, Task, User

OFFICERS = {GlobalRole.CHAIRPERSON, GlobalRole.VICE_CHAIR, GlobalRole.SECRETARY}
LEAD_ROLES = (SigRole.LEAD, SigRole.CO_LEAD)


def is_officer(u: User) -> bool:
    return u.global_role in OFFICERS


def can_administer_accounts(u: User) -> bool:
    """Technical account admin (create accounts, reset passwords): officers and the Webmaster."""
    return is_officer(u) or u.global_role == GlobalRole.WEBMASTER


def led_sig_ids(db: Session, u: User) -> set[uuid.UUID]:
    rows = db.scalars(select(SigMembership.sig_id).where(
        SigMembership.user_id == u.id,
        SigMembership.status == MembershipStatus.APPROVED,
        SigMembership.role.in_(LEAD_ROLES)))
    return set(rows)


def member_sig_ids(db: Session, u: User) -> set[uuid.UUID]:
    rows = db.scalars(select(SigMembership.sig_id).where(
        SigMembership.user_id == u.id, SigMembership.status == MembershipStatus.APPROVED))
    return set(rows)


def leads_sig(db: Session, u: User, sig_id: uuid.UUID) -> bool:
    return sig_id in led_sig_ids(db, u)


def can_manage_sig(db: Session, u: User, sig_id: uuid.UUID) -> bool:
    return is_officer(u) or leads_sig(db, u, sig_id)


def visible_user_ids(db: Session, viewer: User) -> set[uuid.UUID]:
    """Users whose work `viewer` may see (and assign to)."""
    if is_officer(viewer):
        return set(db.scalars(select(User.id)))
    ids = {viewer.id}
    sigs = led_sig_ids(db, viewer)
    if sigs:
        ids |= set(db.scalars(
            select(SigMembership.user_id)
            .join(User, User.id == SigMembership.user_id)
            .where(SigMembership.sig_id.in_(sigs),
                   SigMembership.status == MembershipStatus.APPROVED,
                   User.status != AccountStatus.REMOVED)))
    return ids


def can_view_user(db: Session, viewer: User, target_id: uuid.UUID) -> bool:
    return target_id in visible_user_ids(db, viewer)


def can_view_task(db: Session, viewer: User, task: Task) -> bool:
    return task.created_by == viewer.id or task.assignee_id in visible_user_ids(db, viewer)


def can_manage_task(db: Session, viewer: User, task: Task) -> bool:
    """Edit / delete. Work handed down to you is yours to do, not to edit or delete (TaskForge rule)."""
    if is_officer(viewer):
        return True
    if task.created_by == viewer.id:
        return True
    if task.assignee_id == viewer.id:
        return False
    return leads_sig(db, viewer, task.sig_id)


def can_work_task(db: Session, viewer: User, task: Task) -> bool:
    return task.assignee_id == viewer.id or can_manage_task(db, viewer, task)


def can_review_task(db: Session, viewer: User, task: Task) -> bool:
    """Leads review their SIG's work; officers review any. Nobody reviews their own work."""
    if task.assignee_id == viewer.id:
        return False
    return can_manage_sig(db, viewer, task.sig_id)
