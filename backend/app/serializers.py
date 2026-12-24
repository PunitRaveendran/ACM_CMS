"""Turn ORM rows into plain dicts for the API."""
from .models import (Announcement, AuditLog, CalendarEvent, ChecklistItem, ClubSchedule,
                     DailyStandup, Notification, PersonalTodo, SigMembership, Submission, Task,
                     TaskComment, TopicResource, User)


def membership_out(m: SigMembership) -> dict:
    return {"id": m.id, "sig_id": m.sig_id, "sig_name": m.sig.name if m.sig else None,
            "role": m.role, "status": m.status, "requested_at": m.requested_at}


def user_out(u: User, with_memberships: bool = True) -> dict:
    d = {"id": u.id, "full_name": u.full_name, "email": u.email, "roll_number": u.roll_number,
         "global_role": u.global_role, "status": u.status, "semester": u.semester,
         "avatar_url": u.avatar_url, "github_login": u.github_login,
         "bio": getattr(u, "bio", None),
         "linkedin_url": getattr(u, "linkedin_url", None),
         "skills": getattr(u, "skills", None) or [],
         "is_portfolio_public": getattr(u, "is_portfolio_public", True),
         "created_at": u.created_at, "last_login_at": u.last_login_at}
    if with_memberships:
        d["memberships"] = [membership_out(m) for m in u.memberships]
    return d


def checklist_out(c: ChecklistItem) -> dict:
    return {"id": c.id, "title": c.title, "position": c.position,
            "is_completed": c.is_completed, "completed_at": c.completed_at}


def submission_out(s: Submission) -> dict:
    return {"id": s.id, "task_id": s.task_id, "author_id": s.author_id, "note": s.note,
            "proof_url": s.proof_url, "created_at": s.created_at, "review_status": s.review_status,
            "reviewer_id": s.reviewer_id, "review_comment": s.review_comment, "reviewed_at": s.reviewed_at}


def task_out(t: Task) -> dict:
    return {"id": t.id, "sig_id": t.sig_id, "sig_name": t.sig.name if t.sig else None,
            "deliverable_id": t.deliverable_id, "assignee_id": t.assignee_id,
            "assignee_name": t.assignee.full_name if t.assignee else None,
            "created_by": t.created_by, "creator_name": t.creator.full_name if t.creator else None,
            "topic_id": t.topic_id, "title": t.title, "description": t.description,
            "priority": t.priority, "status": t.status, "progress": t.progress,
            "progress_mode": t.progress_mode, "category": t.category, "tags": t.tags or [],
            "estimate_hours": float(t.estimate_hours) if t.estimate_hours is not None else None,
            "due_at": t.due_at, "created_at": t.created_at, "completed_at": t.completed_at,
            "checklist": [checklist_out(c) for c in t.checklist],
            "submissions": [submission_out(s) for s in t.submissions]}


def comment_out(c: TaskComment) -> dict:
    return {"id": c.id, "task_id": c.task_id, "author_id": c.author_id,
            "author_name": c.author.full_name if c.author else None,
            "body": c.body, "created_at": c.created_at}


def event_out(e: CalendarEvent) -> dict:
    return {"id": e.id, "sig_id": e.sig_id, "title": e.title, "description": e.description,
            "event_type": e.event_type, "starts_at": e.starts_at, "ends_at": e.ends_at,
            "created_by": e.created_by}


def notification_out(n: Notification) -> dict:
    return {"id": n.id, "kind": n.kind, "body": n.body, "task_id": n.task_id,
            "created_at": n.created_at, "read_at": n.read_at}


def audit_out(a: AuditLog) -> dict:
    return {"id": a.id, "actor_id": a.actor_id, "actor_name": a.actor.full_name if a.actor else None,
            "action": a.action, "target_type": a.target_type, "target_id": a.target_id,
            "detail": a.detail, "created_at": a.created_at}


def announcement_out(a: Announcement) -> dict:
    return {
        "id": a.id,
        "title": a.title,
        "content": a.content,
        "urgency": a.urgency,
        "pinned": a.pinned,
        "author_id": a.author_id,
        "author_name": a.author.full_name if a.author else "ACM Officer",
        "created_at": a.created_at,
    }


def resource_out(r: TopicResource) -> dict:
    return {
        "id": r.id,
        "topic_id": r.topic_id,
        "title": r.title,
        "url": r.url,
        "resource_type": r.resource_type,
        "description": r.description,
        "created_by": r.created_by,
        "creator_name": r.creator.full_name if r.creator else None,
        "created_at": r.created_at,
    }


def standup_out(s: DailyStandup) -> dict:
    return {
        "id": s.id,
        "user_id": s.user_id,
        "user_name": s.user.full_name if s.user else None,
        "user_email": s.user.email if s.user else None,
        "avatar_url": s.user.avatar_url if s.user else None,
        "standup_date": str(s.standup_date),
        "tasks_summary": s.tasks_summary,
        "is_blocked": s.is_blocked,
        "blockers": s.blockers,
        "hours_spent": float(s.hours_spent) if s.hours_spent is not None else None,
        "created_at": s.created_at,
        "updated_at": s.updated_at,
    }


def club_schedule_out(c: ClubSchedule) -> dict:
    return {
        "id": c.id,
        "date": str(c.date),
        "is_active": c.is_active,
        "reason": c.reason,
        "created_by": c.created_by,
        "creator_name": c.creator.full_name if c.creator else None,
        "created_at": c.created_at,
    }


def todo_out(t: PersonalTodo) -> dict:
    return {
        "id": t.id,
        "user_id": t.user_id,
        "title": t.title,
        "tag": t.tag,
        "priority": t.priority,
        "completed": t.completed,
        "due_date": str(t.due_date) if t.due_date else None,
        "task_id": t.task_id,
        "created_at": t.created_at,
        "completed_at": t.completed_at,
    }

