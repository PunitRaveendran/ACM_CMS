from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.db import get_db
from ..deps import get_current_user, require_officer
from ..models import ClubSchedule, User
from ..schemas import ClubScheduleIn
from ..serializers import club_schedule_out

router = APIRouter(tags=["schedule"])


@router.get("/schedule")
def get_schedule(
    month: str | None = Query(None, description="YYYY-MM"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    query = select(ClubSchedule)
    if month:
        # filter dates starting with month string
        try:
            target_year, target_month = [int(x) for x in month.split("-")]
            # find all in that month
            rows = db.scalars(query.order_by(ClubSchedule.date.asc())).all()
            filtered = [r for r in rows if r.date.year == target_year and r.date.month == target_month]
            return [club_schedule_out(r) for r in filtered]
        except Exception:
            pass
    rows = db.scalars(query.order_by(ClubSchedule.date.desc()).limit(100)).all()
    return [club_schedule_out(r) for r in rows]


@router.post("/schedule")
def set_schedule_day(
    body: ClubScheduleIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_officer)
):
    try:
        d = datetime.strptime(body.date, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(400, "Invalid date format. Use YYYY-MM-DD")

    sched = db.scalar(select(ClubSchedule).where(ClubSchedule.date == d))
    if sched:
        sched.is_active = body.is_active
        sched.reason = body.reason.strip() if body.reason else None
    else:
        sched = ClubSchedule(
            date=d,
            is_active=body.is_active,
            reason=body.reason.strip() if body.reason else None,
            created_by=user.id,
            created_at=datetime.now(timezone.utc),
        )
        db.add(sched)

    db.commit()
    db.refresh(sched)
    return club_schedule_out(sched)


@router.delete("/schedule/{date_str}")
def reset_schedule_day(
    date_str: str,
    db: Session = Depends(get_db),
    user: User = Depends(require_officer)
):
    try:
        d = datetime.strptime(date_str, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(400, "Invalid date format. Use YYYY-MM-DD")

    sched = db.scalar(select(ClubSchedule).where(ClubSchedule.date == d))
    if sched:
        db.delete(sched)
        db.commit()
    return {"ok": True}

