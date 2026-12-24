import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .. import policies
from ..core.db import get_db
from ..deps import get_current_user
from ..enums import (AccountStatus, MembershipStatus, ProgressMode, ReviewStatus, SigRole, TaskStatus)
from ..models import (ChecklistItem, Deliverable, SigMembership, Submission, Task, TaskComment, User)
from ..schemas import (ChecklistIn, ChecklistPatch, CommentIn, DeliverableIn, ReviewIn, SubmissionIn,
                       TaskCreateIn, TaskPatch)
from ..serializers import comment_out, submission_out, task_out
from ..services import tasks as rules
from ..services.audit import audit, notify

router = APIRouter(tags=["tasks"])


def load_task(db: Session, task_id: uuid.UUID) -> Task:
    t = db.scalar(select(Task).where(Task.id == task_id).execution_options(populate_existing=True))
    if not t:
        raise HTTPException(404, "Task not found")
    return t


def viewable_task(db: Session, me: User, task_id: uuid.UUID) -> Task:
    t = load_task(db, task_id)
    if not policies.can_view_task(db, me, t):
        raise HTTPException(404, "Task not found")  # don't reveal other people's tasks exist
    return t


def _sig_members(db: Session, sig_id) -> list[User]:
    rows = db.scalars(select(SigMembership).where(
        SigMembership.sig_id == sig_id, SigMembership.status == MembershipStatus.APPROVED)).all()
    return [m.user for m in rows if m.user.status == AccountStatus.ACTIVE]


def _make_task(db: Session, *, sig_id, assignee_id, created_by, body, deliverable_id=None) -> Task:
    items = [c.strip() for c in body.checklist if c and c.strip()]
    t = Task(sig_id=sig_id, assignee_id=assignee_id, created_by=created_by, deliverable_id=deliverable_id,
             topic_id=body.topic_id, title=body.title.strip(), description=body.description.strip(),
             priority=body.priority, due_at=body.due_at, category=body.category or "general",
             tags=[x.strip() for x in body.tags if x.strip()], estimate_hours=body.estimate_hours,
             progress_mode=ProgressMode.CHECKLIST if items else ProgressMode.MANUAL)
    t.checklist = [ChecklistItem(title=x, position=i) for i, x in enumerate(items)]
    db.add(t)
    return t


# ----------------------------------------------------------------- create
@router.post("/deliverables", status_code=201)
def create_deliverable(body: DeliverableIn, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    """One piece of work fanned out to many people in a single transaction."""
    if not policies.can_manage_sig(db, me, body.sig_id):
        raise HTTPException(403, "Only this SIG's Lead, Co-Lead or an officer can assign work")
    members = _sig_members(db, body.sig_id)
    tg = body.target
    if tg.mode == "INDIVIDUAL":
        targets = [u for u in members if u.id == tg.user_id]
    elif tg.mode == "SEMESTER":
        if tg.semester is None:
            raise HTTPException(400, "Pick a semester")
        targets = [u for u in members if u.semester == tg.semester]
    else:
        targets = members
    if not targets:
        raise HTTPException(400, "No matching members in this SIG")
    d = Deliverable(sig_id=body.sig_id, created_by=me.id, title=body.title.strip(),
                    description=body.description.strip(), priority=body.priority, due_at=body.due_at)
    db.add(d)
    db.flush()
    created = [_make_task(db, sig_id=body.sig_id, assignee_id=u.id, created_by=me.id, body=body,
                          deliverable_id=d.id) for u in targets]
    db.flush()
    due = f", due {body.due_at:%d %b %Y}" if body.due_at else ""
    for t in created:
        if t.assignee_id != me.id:
            notify(db, t.assignee_id, f'{me.full_name} assigned you "{t.title}"{due}', "assign", t.id)
    audit(db, me.id, "deliverable.created", "sig", body.sig_id, title=d.title, assignees=len(created))
    db.commit()
    return {"deliverable_id": d.id, "tasks_created": len(created)}


@router.post("/tasks", status_code=201)
def create_task(body: TaskCreateIn, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    """A personal task (assignee = you) or, for leads and officers, one task for one person."""
    assignee_id = body.assignee_id or me.id
    if assignee_id not in policies.visible_user_ids(db, me):
        raise HTTPException(403, "You cannot assign work to that person")
    assignee = db.get(User, assignee_id)
    sig_id = body.sig_id
    if sig_id is None:
        sigs = policies.member_sig_ids(db, assignee)
        if len(sigs) != 1:
            raise HTTPException(400, "Choose a SIG for this task")
        sig_id = next(iter(sigs))
    if assignee_id != me.id and not policies.can_manage_sig(db, me, sig_id):
        raise HTTPException(403, "Only this SIG's Lead, Co-Lead or an officer can assign work")
    if sig_id not in policies.member_sig_ids(db, assignee) and not policies.is_officer(me):
        raise HTTPException(400, "That person is not an approved member of this SIG")
    t = _make_task(db, sig_id=sig_id, assignee_id=assignee_id, created_by=me.id, body=body)
    db.flush()
    if assignee_id != me.id:
        notify(db, assignee_id, f'{me.full_name} assigned you "{t.title}"', "assign", t.id)
    audit(db, me.id, "task.created", "task", t.id, title=t.title, assignee=assignee.full_name)
    db.commit()
    return task_out(load_task(db, t.id))


# ----------------------------------------------------------------- read
@router.get("/tasks")
def list_tasks(mine: bool = False, assignee_id: uuid.UUID | None = None, sig_id: uuid.UUID | None = None,
               status: TaskStatus | None = None, db: Session = Depends(get_db),
               me: User = Depends(get_current_user)):
    visible = policies.visible_user_ids(db, me)
    stmt = select(Task).where(or_(Task.assignee_id.in_(visible), Task.created_by == me.id))
    if mine:
        stmt = stmt.where(Task.assignee_id == me.id)
    if assignee_id:
        stmt = stmt.where(Task.assignee_id == assignee_id)
    if sig_id:
        stmt = stmt.where(Task.sig_id == sig_id)
    if status:
        stmt = stmt.where(Task.status == status)
    stmt = stmt.order_by(Task.due_at.asc().nulls_last(), Task.created_at.desc())
    return [task_out(t) for t in db.scalars(stmt).unique()]


@router.get("/tasks/{task_id}")
def get_task(task_id: uuid.UUID, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    t = viewable_task(db, me, task_id)
    comments = db.scalars(select(TaskComment).where(TaskComment.task_id == t.id).order_by(TaskComment.created_at))
    out = task_out(t)
    out["comments"] = [comment_out(c) for c in comments.unique()]
    out["can_manage"] = policies.can_manage_task(db, me, t)
    out["can_work"] = policies.can_work_task(db, me, t)
    out["can_review"] = policies.can_review_task(db, me, t)
    return out


# ----------------------------------------------------------------- update
@router.patch("/tasks/{task_id}")
def patch_task(task_id: uuid.UUID, body: TaskPatch, db: Session = Depends(get_db),
               me: User = Depends(get_current_user)):
    t = viewable_task(db, me, task_id)
    manager = policies.can_manage_task(db, me, t)
    if not manager and t.assignee_id != me.id:
        raise HTTPException(403, "You cannot change this task")
    patch = body.model_dump(exclude_unset=True)
    if not manager:
        extra = set(patch) - {"status", "progress"}
        if extra:
            raise HTTPException(403, "Only the person who assigned this can edit those fields")
        if patch.get("status") in (TaskStatus.SUBMITTED, TaskStatus.DONE):
            raise HTTPException(400, "Submit your proof of work and your Lead will mark it done")
    if "due_at" in patch and patch["due_at"] != t.due_at:
        t.deadline_reminded_at = t.overdue_notified_at = None
        if t.assignee_id != me.id:
            notify(db, t.assignee_id, f'Due date of "{t.title}" changed', "assign", t.id)
    for k in ("title", "description", "priority", "due_at", "category", "tags", "estimate_hours", "topic_id"):
        if k in patch:
            setattr(t, k, patch[k])
    if "progress" in patch and not (t.progress_mode == ProgressMode.CHECKLIST and t.checklist):
        t.progress = rules.clamp(patch["progress"])
    if "status" in patch and patch["status"] is not None:
        rules.set_status(t, patch["status"])
    rules.touch(t)
    db.commit()
    return task_out(load_task(db, t.id))


@router.delete("/tasks/{task_id}")
def delete_task(task_id: uuid.UUID, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    t = viewable_task(db, me, task_id)
    if not policies.can_manage_task(db, me, t):
        raise HTTPException(403, "Work handed to you can't be deleted by you")
    audit(db, me.id, "task.deleted", "task", t.id, title=t.title, assignee=t.assignee.full_name)
    db.delete(t)
    db.commit()
    return {"ok": True}


# ----------------------------------------------------------------- checklist & comments
@router.post("/tasks/{task_id}/checklist", status_code=201)
def add_checklist(task_id: uuid.UUID, body: ChecklistIn, db: Session = Depends(get_db),
                  me: User = Depends(get_current_user)):
    t = viewable_task(db, me, task_id)
    if not policies.can_work_task(db, me, t):
        raise HTTPException(403, "You cannot change this task")
    db.add(ChecklistItem(task_id=t.id, title=body.title.strip(), position=len(t.checklist)))
    if t.progress_mode == ProgressMode.MANUAL and t.progress == 0:
        t.progress_mode = ProgressMode.CHECKLIST
    db.commit()
    t = load_task(db, t.id)
    rules.recompute_progress(t)
    db.commit()
    return task_out(t)


@router.patch("/checklist/{item_id}")
def patch_checklist(item_id: uuid.UUID, body: ChecklistPatch, db: Session = Depends(get_db),
                    me: User = Depends(get_current_user)):
    item = db.get(ChecklistItem, item_id)
    t = viewable_task(db, me, item.task_id) if item else None
    if not t:
        raise HTTPException(404, "Item not found")
    if not policies.can_work_task(db, me, t):
        raise HTTPException(403, "You cannot change this task")
    if body.title is not None:
        item.title = body.title.strip()
    if body.is_completed is not None:
        item.is_completed = body.is_completed
        item.completed_at = datetime.now(timezone.utc) if body.is_completed else None
    db.commit()
    t = load_task(db, t.id)
    rules.recompute_progress(t)
    if t.status == TaskStatus.TODO and any(c.is_completed for c in t.checklist):
        t.status = TaskStatus.IN_PROGRESS
    db.commit()
    return task_out(t)


@router.delete("/checklist/{item_id}")
def delete_checklist(item_id: uuid.UUID, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    item = db.get(ChecklistItem, item_id)
    t = viewable_task(db, me, item.task_id) if item else None
    if not t:
        raise HTTPException(404, "Item not found")
    if not policies.can_manage_task(db, me, t):
        raise HTTPException(403, "Only the person who assigned this can remove checklist items")
    db.delete(item)
    db.commit()
    t = load_task(db, t.id)
    rules.recompute_progress(t)
    db.commit()
    return task_out(t)


@router.post("/tasks/{task_id}/comments", status_code=201)
def add_comment(task_id: uuid.UUID, body: CommentIn, db: Session = Depends(get_db),
                me: User = Depends(get_current_user)):
    t = viewable_task(db, me, task_id)
    c = TaskComment(task_id=t.id, author_id=me.id, body=body.body.strip())
    db.add(c)
    for uid in {t.assignee_id, t.created_by} - {me.id}:
        notify(db, uid, f'{me.full_name} commented on "{t.title}"', "comment", t.id)
    db.commit()
    db.refresh(c)
    return comment_out(c)


# ----------------------------------------------------------------- proof of work & review
@router.post("/tasks/{task_id}/submissions", status_code=201)
def submit_work(task_id: uuid.UUID, body: SubmissionIn, db: Session = Depends(get_db),
                me: User = Depends(get_current_user)):
    t = viewable_task(db, me, task_id)
    if t.assignee_id != me.id:
        raise HTTPException(403, "Only the person assigned can submit work")
    if t.status == TaskStatus.DONE:
        raise HTTPException(400, "This task is already done")
    if not body.note.strip() and not body.proof_url:
        raise HTTPException(400, "Add a note or a proof link")
    s = Submission(task_id=t.id, author_id=me.id, note=body.note.strip(), proof_url=body.proof_url)
    db.add(s)
    t.status = TaskStatus.SUBMITTED
    rules.touch(t)
    reviewers = set(db.scalars(select(SigMembership.user_id).where(
        SigMembership.sig_id == t.sig_id, SigMembership.status == MembershipStatus.APPROVED,
        SigMembership.role.in_(policies.LEAD_ROLES)))) | {t.created_by}
    for uid in reviewers - {me.id}:
        notify(db, uid, f'{me.full_name} submitted "{t.title}" for review', "review", t.id)
    audit(db, me.id, "task.submitted", "task", t.id, title=t.title)
    db.commit()
    db.refresh(s)
    return submission_out(s)


@router.get("/submissions")
def review_queue(status: ReviewStatus = ReviewStatus.PENDING, db: Session = Depends(get_db),
                 me: User = Depends(get_current_user)):
    """Submissions this person is allowed to review."""
    stmt = select(Submission).join(Task, Task.id == Submission.task_id).where(Submission.review_status == status)
    if not policies.is_officer(me):
        stmt = stmt.where(Task.sig_id.in_(policies.led_sig_ids(db, me) or {uuid.uuid4()}))
    stmt = stmt.where(Task.assignee_id != me.id).order_by(Submission.created_at)
    out = []
    for s in db.scalars(stmt):
        t = load_task(db, s.task_id)
        d = submission_out(s)
        d.update({"task_title": t.title, "assignee_name": t.assignee.full_name, "sig_name": t.sig.name})
        out.append(d)
    return out


@router.post("/submissions/{submission_id}/review")
def review(submission_id: uuid.UUID, body: ReviewIn, db: Session = Depends(get_db),
           me: User = Depends(get_current_user)):
    s = db.get(Submission, submission_id)
    t = load_task(db, s.task_id) if s else None
    if not t:
        raise HTTPException(404, "Submission not found")
    if not policies.can_review_task(db, me, t):
        raise HTTPException(403, "You cannot review this work")
    if s.review_status != ReviewStatus.PENDING:
        raise HTTPException(409, "This submission was already reviewed")
    s.review_status = ReviewStatus(body.decision)
    s.reviewer_id, s.review_comment, s.reviewed_at = me.id, body.comment.strip() or None, datetime.now(timezone.utc)
    if s.review_status == ReviewStatus.APPROVED:
        rules.set_status(t, TaskStatus.DONE)
        msg = f'"{t.title}" was approved by {me.full_name}'
    else:
        rules.set_status(t, TaskStatus.IN_PROGRESS)
        msg = f'{me.full_name} asked for changes on "{t.title}"'
    rules.touch(t)
    notify(db, t.assignee_id, msg + (f": {s.review_comment}" if s.review_comment else ""), "review", t.id)
    audit(db, me.id, f"submission.{body.decision.lower()}", "task", t.id, title=t.title)
    db.commit()
    return task_out(load_task(db, t.id))
