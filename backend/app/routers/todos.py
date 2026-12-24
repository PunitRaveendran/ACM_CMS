import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.db import get_db
from ..deps import get_current_user
from ..enums import TaskPriority, TaskStatus
from ..models import PersonalTodo, Task, User
from ..schemas import PersonalTodoIn, PersonalTodoPatch
from ..serializers import todo_out

router = APIRouter(tags=["todos"])


@router.get("/todos")
def list_todos(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.scalars(
        select(PersonalTodo)
        .where(PersonalTodo.user_id == user.id)
        .order_by(PersonalTodo.completed.asc(), PersonalTodo.created_at.desc())
    ).all()
    return [todo_out(r) for r in rows]


@router.post("/todos", status_code=201)
def create_todo(body: PersonalTodoIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    due = None
    if body.due_date:
        try:
            due = datetime.strptime(body.due_date, "%Y-%m-%d").date()
        except ValueError:
            raise HTTPException(400, "Invalid due_date format. Use YYYY-MM-DD")

    todo = PersonalTodo(
        user_id=user.id,
        title=body.title.strip(),
        tag=body.tag.strip() or "Personal",
        priority=body.priority,
        completed=False,
        due_date=due,
        created_at=datetime.now(timezone.utc),
    )
    db.add(todo)
    db.commit()
    db.refresh(todo)
    return todo_out(todo)


@router.patch("/todos/{todo_id}")
def update_todo(todo_id: uuid.UUID, body: PersonalTodoPatch, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    todo = db.get(PersonalTodo, todo_id)
    if not todo or todo.user_id != user.id:
        raise HTTPException(404, "Todo not found")

    if body.title is not None:
        todo.title = body.title.strip()
    if body.tag is not None:
        todo.tag = body.tag.strip() or "Personal"
    if body.priority is not None:
        todo.priority = body.priority
    if body.due_date is not None:
        if body.due_date:
            try:
                todo.due_date = datetime.strptime(body.due_date, "%Y-%m-%d").date()
            except ValueError:
                raise HTTPException(400, "Invalid due_date format. Use YYYY-MM-DD")
        else:
            todo.due_date = None

    if body.completed is not None:
        todo.completed = body.completed
        todo.completed_at = datetime.now(timezone.utc) if body.completed else None

    db.commit()
    db.refresh(todo)
    return todo_out(todo)


@router.delete("/todos/{todo_id}")
def delete_todo(todo_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    todo = db.get(PersonalTodo, todo_id)
    if not todo or todo.user_id != user.id:
        raise HTTPException(404, "Todo not found")
    db.delete(todo)
    db.commit()
    return {"ok": True}


@router.post("/todos/{todo_id}/promote")
def promote_todo_to_task(todo_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Convert a personal TODO into an official ACM Task for proof submission and XP credit."""
    todo = db.get(PersonalTodo, todo_id)
    if not todo or todo.user_id != user.id:
        raise HTTPException(404, "Todo not found")

    prio_map = {
        "LOW": TaskPriority.LOW,
        "MEDIUM": TaskPriority.MEDIUM,
        "HIGH": TaskPriority.HIGH,
    }

    # Find user's approved SIG if any
    sig_id = None
    if user.memberships:
        for m in user.memberships:
            if m.status == "APPROVED":
                sig_id = m.sig_id
                break

    task = Task(
        sig_id=sig_id,
        assignee_id=user.id,
        created_by=user.id,
        title=todo.title,
        description=f"Promoted from personal TODO pad ({todo.tag})",
        priority=prio_map.get(todo.priority, TaskPriority.MEDIUM),
        status=TaskStatus.TODO,
        category="personal",
        tags=[todo.tag.lower(), "personal-todo"],
        due_at=datetime.combine(todo.due_date, datetime.min.time(), tzinfo=timezone.utc) if todo.due_date else None,
        created_at=datetime.now(timezone.utc),
    )
    db.add(task)
    db.flush()

    todo.task_id = task.id
    db.commit()

    return {
        "todo": todo_out(todo),
        "task_id": str(task.id),
        "message": "Successfully promoted to an official task!",
    }

