import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.db import get_db
from ..deps import get_current_user
from ..enums import ReviewStatus, TaskStatus, TopicState
from ..models import DailyStandup, SigMembership, Submission, Task, TopicProgress, User
from ..schemas import PortfolioPatch
from .leaderboard import BADGE_DEFINITIONS, _compute_user_badges

router = APIRouter(tags=["portfolio"])


@router.get("/portfolio/{identifier}")
def get_public_portfolio(identifier: str, db: Session = Depends(get_db)):
    """Public showcase portfolio for a member. No authentication required."""
    user = None
    try:
        u_id = uuid.UUID(identifier)
        user = db.get(User, u_id)
    except ValueError:
        pass

    if not user:
        user = db.scalar(
            select(User).where(
                (User.email == identifier.lower()) | (User.roll_number == identifier.upper())
            )
        )

    if not user:
        raise HTTPException(404, "Member portfolio not found")

    if not getattr(user, "is_portfolio_public", True):
        raise HTTPException(403, "This portfolio has been set to private by the member.")

    # Completed tasks & deliverables
    completed_tasks = db.scalars(
        select(Task).where(
            Task.assignee_id == user.id,
            Task.status == TaskStatus.DONE
        ).order_by(Task.completed_at.desc())
    ).all()

    # Submissions with proofs
    submissions = db.scalars(
        select(Submission).where(
            Submission.author_id == user.id,
            Submission.review_status == ReviewStatus.APPROVED
        ).order_by(Submission.created_at.desc())
    ).all()

    # Standups & streak
    total_standups = db.scalar(
        select(func.count(DailyStandup.id)).where(DailyStandup.user_id == user.id)
    ) or 0

    # Topics completed
    topics_count = db.scalar(
        select(func.count(TopicProgress.topic_id)).where(
            TopicProgress.user_id == user.id,
            TopicProgress.state == TopicState.DONE
        )
    ) or 0

    done_count = len(completed_tasks)
    on_time_count = sum(
        1 for t in completed_tasks
        if not t.due_at or (t.completed_at and t.completed_at <= t.due_at)
    )
    xp = (done_count * 100) + (on_time_count * 25) + (topics_count * 50) + (total_standups * 5)
    earned_badges = _compute_user_badges(done_count, on_time_count, topics_count, xp)

    sigs = [
        {"id": str(m.sig_id), "name": m.sig.name, "role": m.role, "domain": m.sig.domain}
        for m in user.memberships if m.status == "APPROVED" and m.sig
    ]

    return {
        "id": str(user.id),
        "full_name": user.full_name,
        "roll_number": user.roll_number,
        "semester": user.semester,
        "global_role": user.global_role,
        "avatar_url": user.avatar_url,
        "github_login": user.github_login,
        "bio": getattr(user, "bio", None),
        "linkedin_url": getattr(user, "linkedin_url", None),
        "skills": getattr(user, "skills", None) or [],
        "sigs": sigs,
        "stats": {
            "xp": xp,
            "rank": None,
            "tasks_completed": len(completed_tasks),
            "approved_submissions": len(submissions),
            "total_standups": total_standups,
        },
        "badges": earned_badges,
        "projects_and_tasks": [
            {
                "id": str(t.id),
                "title": t.title,
                "description": t.description,
                "category": t.category,
                "tags": t.tags or [],
                "completed_at": t.completed_at,
                "sig_name": t.sig.name if t.sig else None,
            }
            for t in completed_tasks[:15]
        ],
        "verified_proofs": [
            {
                "id": str(s.id),
                "proof_url": s.proof_url,
                "note": s.note,
                "created_at": s.created_at,
            }
            for s in submissions if s.proof_url
        ][:10],
    }


@router.patch("/me/portfolio")
def update_my_portfolio(
    body: PortfolioPatch,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    if body.bio is not None:
        user.bio = body.bio.strip() if body.bio else None
    if body.linkedin_url is not None:
        user.linkedin_url = body.linkedin_url.strip() if body.linkedin_url else None
    if body.skills is not None:
        user.skills = [s.strip() for s in body.skills if s.strip()]
    user.is_portfolio_public = body.is_portfolio_public

    db.commit()
    db.refresh(user)

    return {
        "ok": True,
        "bio": user.bio,
        "linkedin_url": user.linkedin_url,
        "skills": user.skills,
        "is_portfolio_public": user.is_portfolio_public,
    }
