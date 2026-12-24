import urllib.parse
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import policies
from ..core.config import settings
from ..core.db import get_db
from ..deps import get_current_user, require_officer
from ..models import ClubSchedule, DailyStandup, Sig, SigMembership, User
from ..schemas import DailyStandupIn
from ..serializers import standup_out

router = APIRouter(tags=["standups"])


def _club_today() -> date:
    """Return today's date in the configured club timezone."""
    try:
        return datetime.now(ZoneInfo(settings.club_timezone)).date()
    except Exception:
        return datetime.now(timezone.utc).date()


def _calculate_streak(db: Session, user_id) -> int:
    """Calculate current consecutive active-day standup streak."""
    today = _club_today()
    # Fetch dates user submitted standups, ordered desc
    rows = db.scalars(
        select(DailyStandup.standup_date)
        .where(DailyStandup.user_id == user_id)
        .order_by(DailyStandup.standup_date.desc())
    ).all()
    submitted_dates = set(rows)

    # Fetch inactive club days
    inactive_rows = db.scalars(
        select(ClubSchedule.date)
        .where(ClubSchedule.is_active == False)
    ).all()
    inactive_dates = set(inactive_rows)

    streak = 0
    cur = today
    # If today hasn't been submitted yet, streak can continue from yesterday
    if cur not in submitted_dates and cur not in inactive_dates:
        cur = cur - timedelta(days=1)

    for _ in range(365):
        if cur in inactive_dates:
            # Skip inactive club days without breaking streak
            cur = cur - timedelta(days=1)
            continue
        if cur in submitted_dates:
            streak += 1
            cur = cur - timedelta(days=1)
        else:
            break

    return streak


@router.get("/standups/today")
def get_today_standup(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    today = _club_today()
    sched = db.scalar(select(ClubSchedule).where(ClubSchedule.date == today))
    is_active = sched.is_active if sched else True
    reason = sched.reason if sched else None

    standup = db.scalar(
        select(DailyStandup).where(
            DailyStandup.user_id == user.id,
            DailyStandup.standup_date == today
        )
    )
    total_count = db.scalar(
        select(func.count(DailyStandup.id)).where(DailyStandup.user_id == user.id)
    ) or 0
    streak = _calculate_streak(db, user.id)

    return {
        "today": str(today),
        "is_club_active": is_active,
        "inactive_reason": reason,
        "standup": standup_out(standup) if standup else None,
        "streak": streak,
        "total_standups": total_count,
    }


@router.post("/standups")
def submit_standup(body: DailyStandupIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    today = _club_today()
    standup = db.scalar(
        select(DailyStandup).where(
            DailyStandup.user_id == user.id,
            DailyStandup.standup_date == today
        )
    )
    now = datetime.now(timezone.utc)
    if standup:
        standup.tasks_summary = body.tasks_summary.strip()
        standup.is_blocked = body.is_blocked
        standup.blockers = body.blockers.strip() if body.blockers else None
        standup.hours_spent = body.hours_spent
        standup.updated_at = now
    else:
        standup = DailyStandup(
            user_id=user.id,
            standup_date=today,
            tasks_summary=body.tasks_summary.strip(),
            is_blocked=body.is_blocked,
            blockers=body.blockers.strip() if body.blockers else None,
            hours_spent=body.hours_spent,
            created_at=now,
            updated_at=now,
        )
        db.add(standup)

    db.commit()
    db.refresh(standup)

    streak = _calculate_streak(db, user.id)
    return {
        "standup": standup_out(standup),
        "streak": streak,
    }


@router.get("/standups/feed")
def get_standups_feed(
    sig_id: str | None = None,
    target_date: str | None = Query(None, alias="date"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    query_date = datetime.strptime(target_date, "%Y-%m-%d").date() if target_date else _club_today()

    # Query all active members in target scope
    user_query = select(User).where(User.status == "ACTIVE")
    if sig_id:
        user_query = user_query.join(SigMembership, SigMembership.user_id == User.id).where(
            SigMembership.sig_id == sig_id,
            SigMembership.status == "APPROVED"
        )
    all_members = db.scalars(user_query).all()
    all_member_ids = {u.id: u for u in all_members}

    # Query standups for date
    standups_query = select(DailyStandup).where(DailyStandup.standup_date == query_date)
    if sig_id:
        standups_query = standups_query.join(User, User.id == DailyStandup.user_id).join(
            SigMembership, SigMembership.user_id == User.id
        ).where(
            SigMembership.sig_id == sig_id,
            SigMembership.status == "APPROVED"
        )
    standups = db.scalars(standups_query.order_by(DailyStandup.created_at.desc())).all()

    submitted_user_ids = {s.user_id for s in standups}
    pending_users = [
        {"id": u.id, "full_name": u.full_name, "email": u.email, "avatar_url": u.avatar_url}
        for uid, u in all_member_ids.items()
        if uid not in submitted_user_ids
    ]

    blocked_count = sum(1 for s in standups if s.is_blocked)

    # Check active status of that date
    sched = db.scalar(select(ClubSchedule).where(ClubSchedule.date == query_date))

    return {
        "date": str(query_date),
        "is_club_active": sched.is_active if sched else True,
        "inactive_reason": sched.reason if sched else None,
        "total_members": len(all_members),
        "submitted_count": len(standups),
        "pending_count": len(pending_users),
        "blocked_count": blocked_count,
        "submissions": [standup_out(s) for s in standups],
        "pending_members": pending_users,
    }


@router.get("/standups/whatsapp-broadcast")
def get_whatsapp_broadcast(
    request: Request,
    sig_id: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """Generate free WhatsApp group broadcast link and message text for Leads."""
    today = _club_today()
    sig_name = "ACM Chapter"
    if sig_id:
        sig = db.get(Sig, sig_id)
        if sig:
            sig_name = f"ACM {sig.name} SIG"

    # Count pending members
    user_query = select(User).where(User.status == "ACTIVE")
    if sig_id:
        user_query = user_query.join(SigMembership, SigMembership.user_id == User.id).where(
            SigMembership.sig_id == sig_id,
            SigMembership.status == "APPROVED"
        )
    all_members = db.scalars(user_query).all()
    all_member_ids = {u.id for u in all_members}

    standups = (
        db.scalars(
            select(DailyStandup.user_id).where(
                DailyStandup.standup_date == today,
                DailyStandup.user_id.in_(all_member_ids)
            )
        ).all()
        if all_member_ids
        else []
    )
    submitted_set = set(standups)
    pending_count = len(all_member_ids) - len(submitted_set)

    base_url = (request.headers.get("origin") or settings.app_base_url).rstrip("/")
    msg = (
        f"⚡ *{sig_name} Daily Check-In Reminder (8:30 PM)*\n\n"
        f"Hey team! Quick reminder to log your daily progress for today ({today.strftime('%b %d')}).\n"
        f"It takes less than 60 seconds to submit:\n"
        f"👉 {base_url}/standup\n\n"
        f"📊 *Status:* {len(submitted_set)} submitted, {pending_count} pending."
    )

    encoded_msg = urllib.parse.quote(msg)
    wa_url = f"https://wa.me/?text={encoded_msg}"

    return {
        "text": msg,
        "wa_url": wa_url,
        "pending_count": pending_count,
        "submitted_count": len(submitted_set),
    }

