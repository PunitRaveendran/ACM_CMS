import uuid

from sqlalchemy.orm import Session

from ..models import AuditLog, Notification
from .bus import bus


def audit(db: Session, actor_id, action: str, target_type: str, target_id=None, **detail) -> None:
    clean = {k: (str(v) if isinstance(v, uuid.UUID) else v) for k, v in detail.items()}
    db.add(AuditLog(actor_id=actor_id, action=action, target_type=target_type,
                    target_id=target_id, detail=clean))


def notify(db: Session, user_id, body: str, kind: str = "info", task_id=None) -> None:
    n = Notification(user_id=user_id, kind=kind, body=body, task_id=task_id)
    db.add(n)
    bus.publish(user_id, "notification", {
        "kind": kind,
        "body": body,
        "task_id": str(task_id) if task_id else None,
    })
