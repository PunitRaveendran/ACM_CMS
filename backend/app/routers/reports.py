import calendar
from datetime import date, datetime, time, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.db import get_db
from ..deps import get_current_user
from ..enums import AccountStatus, ReviewStatus, TaskStatus
from ..models import (DailyStandup, Sig, SigMembership, Submission, Task,
                      TopicProgress, User)

router = APIRouter(tags=["reports"])


@router.get("/reports/monthly")
def get_monthly_report(
    month: str = Query(..., description="YYYY-MM"),
    sig_id: str | None = Query(None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    try:
        year, m = [int(x) for x in month.split("-")]
        _, last_day = calendar.monthrange(year, m)
        start_date = date(year, m, 1)
        end_date = date(year, m, last_day)
        start_dt = datetime.combine(start_date, time.min, tzinfo=timezone.utc)
        end_dt = datetime.combine(end_date, time.max, tzinfo=timezone.utc)
    except Exception:
        raise HTTPException(400, "Invalid month format. Use YYYY-MM (e.g. 2026-11)")

    # Scope title & sig
    scope_name = "ACM Student Chapter (All SIGs)"
    if sig_id:
        sig = db.get(Sig, sig_id)
        if not sig:
            raise HTTPException(404, "SIG not found")
        scope_name = f"SIG {sig.name}"

    # Filter active members
    user_query = select(User).where(User.status == AccountStatus.ACTIVE)
    if sig_id:
        user_query = user_query.join(SigMembership, SigMembership.user_id == User.id).where(
            SigMembership.sig_id == sig_id,
            SigMembership.status == "APPROVED"
        )
    members = db.scalars(user_query).all()
    member_ids = [u.id for u in members]

    # Standups stats in this month
    standups_in_month = db.scalars(
        select(DailyStandup).where(
            DailyStandup.user_id.in_(member_ids),
            DailyStandup.standup_date >= start_date,
            DailyStandup.standup_date <= end_date
        )
    ).all() if member_ids else []

    total_standups = len(standups_in_month)
    blocked_standups = [s for s in standups_in_month if s.is_blocked]
    total_hours = sum((float(s.hours_spent) for s in standups_in_month if s.hours_spent is not None), 0.0)

    # Tasks stats in this month
    task_query = select(Task).where(
        Task.created_at <= end_dt
    )
    if sig_id:
        task_query = task_query.where(Task.sig_id == sig_id)
    else:
        if member_ids:
            task_query = task_query.where(Task.assignee_id.in_(member_ids))
    tasks = db.scalars(task_query).all() if member_ids else []

    completed_in_month = [
        t for t in tasks
        if t.status == TaskStatus.DONE and t.completed_at and start_dt <= t.completed_at <= end_dt
    ]
    total_completed = len(completed_in_month)
    on_time_count = sum(1 for t in completed_in_month if not t.due_at or t.completed_at <= t.due_at)
    on_time_rate = round((on_time_count / total_completed * 100), 1) if total_completed > 0 else 100.0

    # Submissions / Proofs in this month
    submissions = db.scalars(
        select(Submission).where(
            Submission.author_id.in_(member_ids),
            Submission.created_at >= start_dt,
            Submission.created_at <= end_dt
        )
    ).all() if member_ids else []

    approved_subs = [s for s in submissions if s.review_status == ReviewStatus.APPROVED]
    github_proofs = [s for s in submissions if s.proof_url and "github.com" in s.proof_url]

    # Member breakdown table
    member_stats = []
    for m in members:
        m_standups = [s for s in standups_in_month if s.user_id == m.id]
        m_completed = [t for t in completed_in_month if t.assignee_id == m.id]
        m_xp = (len(m_completed) * 20) + (len(m_standups) * 5)
        member_stats.append({
            "id": str(m.id),
            "full_name": m.full_name,
            "email": m.email,
            "roll_number": m.roll_number,
            "standups_count": len(m_standups),
            "tasks_completed": len(m_completed),
            "estimated_xp": m_xp,
            "active_blockers": sum(1 for s in m_standups if s.is_blocked),
        })

    member_stats.sort(key=lambda x: x["estimated_xp"], reverse=True)

    return {
        "month": month,
        "scope_name": scope_name,
        "sig_id": sig_id,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "period": {
            "start": str(start_date),
            "end": str(end_date),
            "days_in_month": last_day,
        },
        "summary": {
            "total_members": len(members),
            "total_standups": total_standups,
            "avg_standups_per_member": round(total_standups / max(len(members), 1), 1),
            "total_hours_logged": round(total_hours, 1),
            "tasks_completed": total_completed,
            "on_time_rate": on_time_rate,
            "submissions_count": len(submissions),
            "approved_submissions": len(approved_subs),
            "github_contributions": len(github_proofs),
            "blockers_raised": len(blocked_standups),
        },
        "top_performers": member_stats[:5],
        "roster_breakdown": member_stats,
    }

