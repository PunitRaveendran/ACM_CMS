"""Deadline / overdue notifications, ported from TaskForge's checkReminders. Runs from the
scheduler and is also called directly by tests."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.config import settings
from ..enums import MembershipStatus, SigRole, TaskStatus
from ..models import SigMembership, Task
from .audit import notify

SKIP = (TaskStatus.DONE, TaskStatus.SUBMITTED)  # submitted work is waiting on a reviewer, not late


def run_reminders(db: Session, now: datetime | None = None) -> int:
    now = now or datetime.now(timezone.utc)
    lead = timedelta(hours=settings.reminder_lead_hours)
    sent = 0
    tasks = db.scalars(select(Task).where(Task.due_at.is_not(None), Task.status.not_in(SKIP))).all()
    for t in tasks:
        people = {t.assignee_id, t.created_by}
        if t.overdue_notified_at is None and t.due_at <= now:
            leads = db.scalars(select(SigMembership.user_id).where(
                SigMembership.sig_id == t.sig_id, SigMembership.status == MembershipStatus.APPROVED,
                SigMembership.role.in_((SigRole.LEAD, SigRole.CO_LEAD))))
            for uid in people | set(leads):
                notify(db, uid, f'"{t.title}" is overdue ({t.progress}% done)', "overdue", t.id)
                sent += 1
            t.overdue_notified_at = now
            t.deadline_reminded_at = t.deadline_reminded_at or now
        elif t.deadline_reminded_at is None and now < t.due_at <= now + lead:
            hrs = max(1, round((t.due_at - now).total_seconds() / 3600))
            for uid in people:
                notify(db, uid, f'"{t.title}" is due in {hrs}h ({t.progress}% done)', "deadline", t.id)
                sent += 1
            t.deadline_reminded_at = now
    db.commit()
    return sent
