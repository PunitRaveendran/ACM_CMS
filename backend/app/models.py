"""SQLAlchemy mapping of db/schema.sql. The SQL file is the source of truth for the database."""
import uuid
from datetime import date, datetime

from sqlalchemy import (ARRAY, Boolean, Date, DateTime, Enum, ForeignKey, Integer, Numeric,
                        SmallInteger, Text, UniqueConstraint, Uuid, func)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

from . import enums as E


def pg_enum(py_enum, name):
    return Enum(py_enum, name=name, create_type=False, native_enum=True)


class Base(DeclarativeBase):
    pass


def uid_pk():
    return mapped_column(Uuid, primary_key=True, default=uuid.uuid4)


def now_col(**kw):
    return mapped_column(DateTime(timezone=True), server_default=func.now(), **kw)


class User(Base):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = uid_pk()
    full_name: Mapped[str] = mapped_column(Text)
    email: Mapped[str] = mapped_column(Text, unique=True)
    roll_number: Mapped[str | None] = mapped_column(Text, unique=True)
    password_hash: Mapped[str] = mapped_column(Text)
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False)
    global_role: Mapped[E.GlobalRole] = mapped_column(pg_enum(E.GlobalRole, "global_role"), default=E.GlobalRole.MEMBER)
    status: Mapped[E.AccountStatus] = mapped_column(pg_enum(E.AccountStatus, "account_status"), default=E.AccountStatus.ACTIVE)
    semester: Mapped[int | None] = mapped_column(SmallInteger)
    avatar_url: Mapped[str | None] = mapped_column(Text)
    github_login: Mapped[str | None] = mapped_column(Text)
    bio: Mapped[str | None] = mapped_column(Text)
    linkedin_url: Mapped[str | None] = mapped_column(Text)
    skills: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)
    is_portfolio_public: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = now_col()
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))

    memberships: Mapped[list["SigMembership"]] = relationship(
        foreign_keys="SigMembership.user_id", back_populates="user", lazy="selectin")


class Sig(Base):
    __tablename__ = "sigs"
    id: Mapped[uuid.UUID] = uid_pk()
    name: Mapped[str] = mapped_column(Text, unique=True)
    domain: Mapped[str] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text, default="")
    color: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = now_col()


class SigMembership(Base):
    __tablename__ = "sig_memberships"
    id: Mapped[uuid.UUID] = uid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"))
    sig_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("sigs.id", ondelete="CASCADE"))
    role: Mapped[E.SigRole] = mapped_column(pg_enum(E.SigRole, "sig_role"), default=E.SigRole.MEMBER)
    status: Mapped[E.MembershipStatus] = mapped_column(pg_enum(E.MembershipStatus, "membership_status"), default=E.MembershipStatus.PENDING)
    requested_at: Mapped[datetime] = now_col()
    decided_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    user: Mapped[User] = relationship(foreign_keys=[user_id], back_populates="memberships")
    sig: Mapped[Sig] = relationship(lazy="joined")


class PositionRequest(Base):
    __tablename__ = "position_requests"
    id: Mapped[uuid.UUID] = uid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"))
    position: Mapped[E.PositionKind] = mapped_column(pg_enum(E.PositionKind, "position_kind"))
    sig_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("sigs.id", ondelete="CASCADE"))
    reason: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[E.MembershipStatus] = mapped_column(pg_enum(E.MembershipStatus, "membership_status"), default=E.MembershipStatus.PENDING)
    requested_at: Mapped[datetime] = now_col()
    decided_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decision_note: Mapped[str | None] = mapped_column(Text)

    user: Mapped[User] = relationship(foreign_keys=[user_id], lazy="joined")
    sig: Mapped[Sig | None] = relationship(lazy="joined")


class LearningPath(Base):
    __tablename__ = "learning_paths"
    id: Mapped[uuid.UUID] = uid_pk()
    sig_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("sigs.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(Text)
    topics: Mapped[list["Topic"]] = relationship(order_by="Topic.position", lazy="selectin")


class Topic(Base):
    __tablename__ = "topics"
    id: Mapped[uuid.UUID] = uid_pk()
    path_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("learning_paths.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(Text)
    position: Mapped[int] = mapped_column(SmallInteger)
    resources: Mapped[list["TopicResource"]] = relationship(
        order_by="TopicResource.created_at", lazy="selectin", cascade="all, delete-orphan")


class TopicResource(Base):
    __tablename__ = "topic_resources"
    id: Mapped[uuid.UUID] = uid_pk()
    topic_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("topics.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(Text)
    url: Mapped[str] = mapped_column(Text)
    resource_type: Mapped[str] = mapped_column(Text, default="DOCS")
    description: Mapped[str] = mapped_column(Text, default="")
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = now_col()

    creator: Mapped["User"] = relationship(foreign_keys=[created_by], lazy="joined")


class TopicProgress(Base):
    __tablename__ = "topic_progress"
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    topic_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("topics.id", ondelete="CASCADE"), primary_key=True)
    state: Mapped[E.TopicState] = mapped_column(pg_enum(E.TopicState, "topic_state"), default=E.TopicState.NOT_STARTED)
    updated_at: Mapped[datetime] = now_col()


class Deliverable(Base):
    __tablename__ = "deliverables"
    id: Mapped[uuid.UUID] = uid_pk()
    sig_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("sigs.id", ondelete="CASCADE"))
    created_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    title: Mapped[str] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text, default="")
    priority: Mapped[E.TaskPriority] = mapped_column(pg_enum(E.TaskPriority, "task_priority"), default=E.TaskPriority.MEDIUM)
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = now_col()


class Task(Base):
    __tablename__ = "tasks"
    id: Mapped[uuid.UUID] = uid_pk()
    sig_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("sigs.id", ondelete="CASCADE"))
    deliverable_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("deliverables.id", ondelete="SET NULL"))
    assignee_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    created_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    topic_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("topics.id", ondelete="SET NULL"))
    parent_task_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("tasks.id", ondelete="SET NULL"))
    title: Mapped[str] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text, default="")
    priority: Mapped[E.TaskPriority] = mapped_column(pg_enum(E.TaskPriority, "task_priority"), default=E.TaskPriority.MEDIUM)
    status: Mapped[E.TaskStatus] = mapped_column(pg_enum(E.TaskStatus, "task_status"), default=E.TaskStatus.TODO)
    progress: Mapped[int] = mapped_column(SmallInteger, default=0)
    progress_mode: Mapped[E.ProgressMode] = mapped_column(pg_enum(E.ProgressMode, "progress_mode"), default=E.ProgressMode.MANUAL)
    category: Mapped[str] = mapped_column(Text, default="general")
    tags: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)
    estimate_hours: Mapped[float | None] = mapped_column(Numeric(5, 1))
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deadline_reminded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    overdue_notified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = now_col()
    updated_at: Mapped[datetime] = now_col()
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    sig: Mapped[Sig] = relationship(lazy="joined")
    assignee: Mapped[User] = relationship(foreign_keys=[assignee_id], lazy="joined")
    creator: Mapped[User] = relationship(foreign_keys=[created_by], lazy="joined")
    checklist: Mapped[list["ChecklistItem"]] = relationship(
        order_by="ChecklistItem.position", lazy="selectin", cascade="all, delete-orphan")
    submissions: Mapped[list["Submission"]] = relationship(
        order_by="Submission.created_at", lazy="selectin", cascade="all, delete-orphan")


class ChecklistItem(Base):
    __tablename__ = "checklist_items"
    id: Mapped[uuid.UUID] = uid_pk()
    task_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("tasks.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(Text)
    position: Mapped[int] = mapped_column(SmallInteger, default=0)
    is_completed: Mapped[bool] = mapped_column(Boolean, default=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class TaskComment(Base):
    __tablename__ = "task_comments"
    id: Mapped[uuid.UUID] = uid_pk()
    task_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("tasks.id", ondelete="CASCADE"))
    author_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = now_col()
    author: Mapped[User] = relationship(lazy="joined")


class Submission(Base):
    __tablename__ = "submissions"
    id: Mapped[uuid.UUID] = uid_pk()
    task_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("tasks.id", ondelete="CASCADE"))
    author_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    note: Mapped[str] = mapped_column(Text, default="")
    proof_url: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = now_col()
    review_status: Mapped[E.ReviewStatus] = mapped_column(pg_enum(E.ReviewStatus, "review_status"), default=E.ReviewStatus.PENDING)
    reviewer_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    review_comment: Mapped[str | None] = mapped_column(Text)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class CalendarEvent(Base):
    __tablename__ = "calendar_events"
    id: Mapped[uuid.UUID] = uid_pk()
    sig_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("sigs.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text, default="")
    event_type: Mapped[E.EventType] = mapped_column(pg_enum(E.EventType, "event_type"), default=E.EventType.EVENT)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))


class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[uuid.UUID] = uid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(Text)
    body: Mapped[str] = mapped_column(Text)
    task_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("tasks.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = now_col()
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AuditLog(Base):
    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(Text)
    target_type: Mapped[str] = mapped_column(Text)
    target_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    detail: Mapped[dict] = mapped_column(JSONB, default=dict)
    created_at: Mapped[datetime] = now_col()
    actor: Mapped[User | None] = relationship(lazy="joined")


class Announcement(Base):
    __tablename__ = "announcements"
    id: Mapped[uuid.UUID] = uid_pk()
    title: Mapped[str] = mapped_column(Text)
    content: Mapped[str] = mapped_column(Text)
    urgency: Mapped[str] = mapped_column(Text, default="INFO")
    pinned: Mapped[bool] = mapped_column(Boolean, default=True)
    author_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = now_col()

    author: Mapped[User | None] = relationship(lazy="joined")


class DailyStandup(Base):
    __tablename__ = "daily_standups"
    __table_args__ = (UniqueConstraint("user_id", "standup_date", name="uq_user_standup_date"),)

    id: Mapped[uuid.UUID] = uid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"))
    standup_date: Mapped[date] = mapped_column(Date)
    tasks_summary: Mapped[str] = mapped_column(Text)
    is_blocked: Mapped[bool] = mapped_column(Boolean, default=False)
    blockers: Mapped[str | None] = mapped_column(Text)
    hours_spent: Mapped[float | None] = mapped_column(Numeric(3, 1))
    created_at: Mapped[datetime] = now_col()
    updated_at: Mapped[datetime] = now_col()

    user: Mapped[User] = relationship(lazy="joined")


class ClubSchedule(Base):
    __tablename__ = "club_schedule"

    id: Mapped[uuid.UUID] = uid_pk()
    date: Mapped[date] = mapped_column(Date, unique=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    reason: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = now_col()

    creator: Mapped[User | None] = relationship(lazy="joined")


class PersonalTodo(Base):
    __tablename__ = "personal_todos"

    id: Mapped[uuid.UUID] = uid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(Text)
    tag: Mapped[str] = mapped_column(Text, default="Personal")
    priority: Mapped[str] = mapped_column(Text, default="MEDIUM")
    completed: Mapped[bool] = mapped_column(Boolean, default=False)
    due_date: Mapped[date | None] = mapped_column(Date)
    task_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("tasks.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = now_col()
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    user: Mapped[User] = relationship(lazy="joined")

