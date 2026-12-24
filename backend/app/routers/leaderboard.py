import uuid
from typing import Any
from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..deps import get_current_user, get_db
from ..enums import AccountStatus, TaskStatus, TopicState
from ..models import SigMembership, Task, TopicProgress, User

router = APIRouter(prefix="/leaderboard", tags=["leaderboard"])

BADGE_DEFINITIONS = [
    {
        "id": "FIRST_STEP",
        "title": "First Deliverable",
        "icon": "Rocket",
        "description": "Completed your first assigned deliverable",
    },
    {
        "id": "SPRINT_CHAMP",
        "title": "Sprint Finisher",
        "icon": "Target",
        "description": "Completed 3 or more chapter deliverables",
    },
    {
        "id": "TASK_TITAN",
        "title": "Task Titan",
        "icon": "Zap",
        "description": "Completed 10+ chapter deliverables",
    },
    {
        "id": "KNOWLEDGE_SEEKER",
        "title": "Roadmap Explorer",
        "icon": "Compass",
        "description": "Mastered your first SIG roadmap topic",
    },
    {
        "id": "SCHOLAR",
        "title": "Master Scholar",
        "icon": "GraduationCap",
        "description": "Completed 3 or more roadmap topics",
    },
    {
        "id": "EARLY_BIRD",
        "title": "Early Bird",
        "icon": "Clock",
        "description": "Delivered verified work ahead of the deadline",
    },
    {
        "id": "CENTURION",
        "title": "Chapter Pillar",
        "icon": "ShieldCheck",
        "description": "Accumulated over 500 Chapter XP",
    },
    {
        "id": "LEGEND",
        "title": "Chapter Legend",
        "icon": "Crown",
        "description": "Accumulated over 1,000 Chapter XP",
    },
]


def _compute_user_badges(tasks_completed: int, on_time_tasks: int, topics_completed: int, points: int) -> list[dict]:
    badges = []
    if tasks_completed >= 1:
        badges.append(BADGE_DEFINITIONS[0])
    if tasks_completed >= 3:
        badges.append(BADGE_DEFINITIONS[1])
    if tasks_completed >= 10:
        badges.append(BADGE_DEFINITIONS[2])
    if topics_completed >= 1:
        badges.append(BADGE_DEFINITIONS[3])
    if topics_completed >= 3:
        badges.append(BADGE_DEFINITIONS[4])
    if on_time_tasks >= 1:
        badges.append(BADGE_DEFINITIONS[5])
    if points >= 500:
        badges.append(BADGE_DEFINITIONS[6])
    if points >= 1000:
        badges.append(BADGE_DEFINITIONS[7])
    return badges


@router.get("")
def get_leaderboard(
    sig_id: uuid.UUID | None = Query(default=None),
    db: Session = Depends(get_db),
    me: User = Depends(get_current_user),
) -> dict[str, Any]:
    # Active users query
    user_query = select(User).where(User.status == AccountStatus.ACTIVE)
    if sig_id:
        user_query = user_query.join(SigMembership, SigMembership.user_id == User.id).where(
            SigMembership.sig_id == sig_id,
            SigMembership.status == "APPROVED",
        )

    users = db.scalars(user_query).unique().all()

    # Pre-fetch completed tasks stats
    task_filter = [Task.status == TaskStatus.DONE]
    if sig_id:
        task_filter.append(Task.sig_id == sig_id)

    completed_tasks = db.scalars(
        select(Task).where(*task_filter)
    ).all()

    user_tasks: dict[uuid.UUID, list[Task]] = {}
    for t in completed_tasks:
        user_tasks.setdefault(t.assignee_id, []).append(t)

    # Pre-fetch topic completions
    topic_completions = db.scalars(
        select(TopicProgress).where(TopicProgress.state == TopicState.DONE)
    ).all()

    user_topics: dict[uuid.UUID, int] = {}
    for tp in topic_completions:
        user_topics[tp.user_id] = user_topics.get(tp.user_id, 0) + 1

    entries = []
    for u in users:
        tasks = user_tasks.get(u.id, [])
        done_count = len(tasks)
        on_time_count = sum(
            1 for t in tasks
            if not t.due_at or (t.completed_at and t.completed_at <= t.due_at)
        )
        topics_count = user_topics.get(u.id, 0)

        # XP calculation: 100 pts per done task + 25 pts on-time bonus + 50 pts per topic
        points = (done_count * 100) + (on_time_count * 25) + (topics_count * 50)
        badges = _compute_user_badges(done_count, on_time_count, topics_count, points)

        sig_names = [
            m.sig.name
            for m in u.memberships
            if m.status == "APPROVED" and m.sig
        ]

        entries.append({
            "user_id": u.id,
            "full_name": u.full_name,
            "avatar_url": u.avatar_url,
            "global_role": u.global_role,
            "sig_names": sig_names,
            "tasks_completed": done_count,
            "on_time_tasks": on_time_count,
            "topics_completed": topics_count,
            "points": points,
            "badges": badges,
        })

    # Sort descending by points, then by tasks completed, then by name
    entries.sort(key=lambda x: (x["points"], x["tasks_completed"], x["topics_completed"]), reverse=True)

    # Assign ranks
    for idx, e in enumerate(entries, start=1):
        e["rank"] = idx

    my_entry = next((e for e in entries if e["user_id"] == me.id), None)

    return {
        "leaderboard": entries,
        "my_stats": my_entry,
        "available_badges": BADGE_DEFINITIONS,
    }

