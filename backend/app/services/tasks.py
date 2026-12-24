"""Task lifecycle rules ported from TaskForge's service.js (progress clamp, checklist-driven
progress, completion stamps)."""
from datetime import datetime, timezone

from ..enums import ProgressMode, TaskStatus
from ..models import Task


def clamp(n) -> int:
    try:
        return max(0, min(100, round(float(n))))
    except (TypeError, ValueError):
        return 0


def recompute_progress(task: Task) -> None:
    if task.progress_mode == ProgressMode.CHECKLIST and task.checklist:
        done = sum(1 for c in task.checklist if c.is_completed)
        task.progress = clamp(done * 100 / len(task.checklist))


def set_status(task: Task, status: TaskStatus) -> None:
    task.status = status
    if status == TaskStatus.DONE:
        task.progress = 100
        task.completed_at = datetime.now(timezone.utc)
    else:
        task.completed_at = None


def touch(task: Task) -> None:
    task.updated_at = datetime.now(timezone.utc)
