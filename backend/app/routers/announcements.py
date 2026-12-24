import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from ..deps import get_current_user, get_db, require_officer
from ..models import Announcement, User
from ..schemas import AnnouncementIn
from ..serializers import announcement_out

router = APIRouter(prefix="/announcements", tags=["announcements"])


@router.get("")
def list_announcements(
    pinned_only: bool = False,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    query = select(Announcement)
    if pinned_only:
        query = query.where(Announcement.pinned.is_(True))
    query = query.order_by(desc(Announcement.pinned), desc(Announcement.created_at))
    rows = db.scalars(query).all()
    return [announcement_out(a) for a in rows]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_announcement(
    data: AnnouncementIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_officer),
):
    ann = Announcement(
        title=data.title,
        content=data.content,
        urgency=data.urgency,
        pinned=data.pinned,
        author_id=user.id,
    )
    db.add(ann)
    db.commit()
    db.refresh(ann)
    return announcement_out(ann)


@router.delete("/{ann_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_announcement(
    ann_id: uuid.UUID,
    db: Session = Depends(get_db),
    _user: User = Depends(require_officer),
):
    ann = db.get(Announcement, ann_id)
    if not ann:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Announcement not found")
    db.delete(ann)
    db.commit()
