import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import policies
from ..core.db import get_db
from ..deps import get_current_user
from ..models import LearningPath, Topic, TopicProgress, TopicResource, User
from ..schemas import PathIn, TopicIn, TopicResourceIn, TopicStateIn
from ..serializers import resource_out
from ..services.audit import audit

router = APIRouter(tags=["learning"])


def _path_out(p: LearningPath) -> dict:
    return {
        "id": p.id,
        "sig_id": p.sig_id,
        "name": p.name,
        "topics": [
            {
                "id": t.id,
                "title": t.title,
                "position": t.position,
                "resources": [resource_out(r) for r in t.resources] if getattr(t, "resources", None) else [],
            }
            for t in p.topics
        ],
    }


def _can_read_sig(db, me, sig_id) -> bool:
    return policies.is_officer(me) or sig_id in policies.member_sig_ids(db, me)


@router.get("/sigs/{sig_id}/paths")
def list_paths(sig_id: uuid.UUID, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    if not _can_read_sig(db, me, sig_id):
        raise HTTPException(403, "Join this SIG to see its learning paths")
    rows = db.scalars(select(LearningPath).where(LearningPath.sig_id == sig_id).order_by(LearningPath.name))
    return [_path_out(p) for p in rows]


@router.post("/sigs/{sig_id}/paths", status_code=201)
def create_path(sig_id: uuid.UUID, body: PathIn, db: Session = Depends(get_db),
                me: User = Depends(get_current_user)):
    if not policies.can_manage_sig(db, me, sig_id):
        raise HTTPException(403, "Only this SIG's Lead, Co-Lead or an officer can edit paths")
    p = LearningPath(sig_id=sig_id, name=body.name.strip())
    db.add(p)
    db.flush()
    audit(db, me.id, "path.created", "sig", sig_id, name=p.name)
    db.commit()
    db.refresh(p)
    return _path_out(p)


@router.post("/paths/{path_id}/topics", status_code=201)
def add_topic(path_id: uuid.UUID, body: TopicIn, db: Session = Depends(get_db),
              me: User = Depends(get_current_user)):
    p = db.get(LearningPath, path_id)
    if not p:
        raise HTTPException(404, "Path not found")
    if not policies.can_manage_sig(db, me, p.sig_id):
        raise HTTPException(403, "Only this SIG's Lead, Co-Lead or an officer can edit paths")
    nxt = (db.scalar(select(func.max(Topic.position)).where(Topic.path_id == path_id)) or 0) + 1
    t = Topic(path_id=path_id, title=body.title.strip(), position=nxt)
    db.add(t)
    db.commit()
    return {"id": t.id, "title": t.title, "position": t.position}


@router.get("/me/topic-progress")
def my_progress(db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    rows = db.scalars(select(TopicProgress).where(TopicProgress.user_id == me.id))
    return [{"topic_id": r.topic_id, "state": r.state, "updated_at": r.updated_at} for r in rows]


@router.put("/me/topics/{topic_id}")
def set_topic_state(topic_id: uuid.UUID, body: TopicStateIn, db: Session = Depends(get_db),
                    me: User = Depends(get_current_user)):
    topic = db.get(Topic, topic_id)
    path = db.get(LearningPath, topic.path_id) if topic else None
    if not path or path.sig_id not in policies.member_sig_ids(db, me):
        raise HTTPException(403, "You can only track topics in a SIG you belong to")
    row = db.get(TopicProgress, (me.id, topic_id)) or TopicProgress(user_id=me.id, topic_id=topic_id)
    row.state = body.state
    row.updated_at = datetime.now(timezone.utc)
    db.add(row)
    db.commit()
    return {"topic_id": topic_id, "state": row.state}


@router.post("/topics/{topic_id}/resources", status_code=201)
def add_topic_resource(
    topic_id: uuid.UUID,
    body: TopicResourceIn,
    db: Session = Depends(get_db),
    me: User = Depends(get_current_user),
):
    topic = db.get(Topic, topic_id)
    if not topic:
        raise HTTPException(404, "Topic not found")
    path = db.get(LearningPath, topic.path_id)
    if not path or not policies.can_manage_sig(db, me, path.sig_id):
        raise HTTPException(403, "Only this SIG's Lead, Co-Lead or an officer can add resources")

    res = TopicResource(
        topic_id=topic_id,
        title=body.title.strip(),
        url=body.url.strip(),
        resource_type=body.resource_type,
        description=body.description.strip(),
        created_by=me.id,
    )
    db.add(res)
    db.commit()
    db.refresh(res)
    return resource_out(res)


@router.delete("/resources/{resource_id}", status_code=204)
def delete_topic_resource(
    resource_id: uuid.UUID,
    db: Session = Depends(get_db),
    me: User = Depends(get_current_user),
):
    res = db.get(TopicResource, resource_id)
    if not res:
        raise HTTPException(404, "Resource not found")
    topic = db.get(Topic, res.topic_id)
    path = db.get(LearningPath, topic.path_id) if topic else None
    if not path:
        raise HTTPException(404, "Path not found")
    if res.created_by != me.id and not policies.can_manage_sig(db, me, path.sig_id):
        raise HTTPException(403, "Not allowed to delete this resource")
    db.delete(res)
    db.commit()
