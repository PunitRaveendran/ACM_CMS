import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

from .enums import (AccountStatus, EventType, GlobalRole, PositionKind, SigRole, TaskPriority, TaskStatus,
                    TopicState)


class SignupIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    roll_number: str | None = Field(default=None, max_length=40)
    semester: int | None = Field(default=None, ge=1, le=8)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class MePatch(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    semester: int | None = Field(default=None, ge=1, le=8)
    github_login: str | None = Field(default=None, max_length=60)
    bio: str | None = Field(default=None, max_length=500)
    linkedin_url: str | None = Field(default=None, max_length=300)
    skills: list[str] | None = None
    is_portfolio_public: bool | None = None


class PasswordChangeIn(BaseModel):
    current: str
    new: str = Field(min_length=8, max_length=128)


class UserPatch(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    status: AccountStatus | None = None
    global_role: GlobalRole | None = None
    semester: int | None = Field(default=None, ge=1, le=8)


class AdminCreateUserIn(SignupIn):
    global_role: GlobalRole = GlobalRole.MEMBER


class ResetPasswordIn(BaseModel):
    password: str = Field(min_length=8, max_length=128)


class MembershipCreate(BaseModel):
    user_id: uuid.UUID
    sig_id: uuid.UUID
    role: SigRole = SigRole.MEMBER


class MembershipPatch(BaseModel):
    role: SigRole


class PathIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class TopicIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)


class TopicStateIn(BaseModel):
    state: TopicState


class Target(BaseModel):
    mode: Literal["INDIVIDUAL", "SEMESTER", "ALL"]
    user_id: uuid.UUID | None = None
    semester: int | None = Field(default=None, ge=1, le=8)


class DeliverableIn(BaseModel):
    sig_id: uuid.UUID
    title: str = Field(min_length=1, max_length=200)
    description: str = ""
    priority: TaskPriority = TaskPriority.MEDIUM
    due_at: datetime | None = None
    checklist: list[str] = []
    topic_id: uuid.UUID | None = None
    category: str = "general"
    tags: list[str] = []
    estimate_hours: float | None = Field(default=None, ge=0, le=999)
    target: Target


class TaskCreateIn(BaseModel):
    sig_id: uuid.UUID | None = None
    assignee_id: uuid.UUID | None = None
    title: str = Field(min_length=1, max_length=200)
    description: str = ""
    priority: TaskPriority = TaskPriority.MEDIUM
    due_at: datetime | None = None
    checklist: list[str] = []
    topic_id: uuid.UUID | None = None
    category: str = "general"
    tags: list[str] = []
    estimate_hours: float | None = Field(default=None, ge=0, le=999)


class TaskPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    priority: TaskPriority | None = None
    status: TaskStatus | None = None
    progress: int | None = None
    due_at: datetime | None = None
    category: str | None = None
    tags: list[str] | None = None
    estimate_hours: float | None = None
    topic_id: uuid.UUID | None = None


class ChecklistIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)


class ChecklistPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    is_completed: bool | None = None


class CommentIn(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


def _validate_http_url(v: str | None, label: str = "URL") -> str | None:
    if not v or not v.strip():
        return None
    v = v.strip()
    from urllib.parse import urlparse
    parsed = urlparse(v)
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        raise ValueError(f"{label} must be a valid URL starting with http:// or https://")
    if any(c in v for c in (" ", "\t", "\n", "\r", "<", ">", '"', "'")):
        raise ValueError(f"{label} contains invalid characters")
    return v


class SubmissionIn(BaseModel):
    note: str = Field(default="", max_length=4000)
    proof_url: str | None = Field(default=None, max_length=500)

    @field_validator("proof_url")
    @classmethod
    def _http(cls, v: str | None) -> str | None:
        return _validate_http_url(v, "Proof link")


class ReviewIn(BaseModel):
    decision: Literal["APPROVED", "CHANGES_REQUESTED"]
    comment: str = Field(default="", max_length=2000)


class EventIn(BaseModel):
    sig_id: uuid.UUID | None = None
    title: str = Field(min_length=1, max_length=200)
    description: str = ""
    event_type: EventType = EventType.EVENT
    starts_at: datetime
    ends_at: datetime | None = None


class EventPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    event_type: EventType | None = None
    starts_at: datetime | None = None
    ends_at: datetime | None = None


class ReadIn(BaseModel):
    ids: list[uuid.UUID] = []
    all: bool = False


class ChairTransferIn(BaseModel):
    successor_id: uuid.UUID


class PositionRequestIn(BaseModel):
    position: PositionKind
    sig_id: uuid.UUID | None = None
    reason: str = Field(default="", max_length=1000)


class PositionDecisionIn(BaseModel):
    replace: bool = False          # approve even if the seat is taken: the current holder goes back to Member
    note: str = Field(default="", max_length=1000)


class AnnouncementIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1, max_length=4000)
    urgency: Literal["INFO", "WARNING", "EVENT", "SUCCESS"] = "INFO"
    pinned: bool = True


class TopicResourceIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    url: str = Field(min_length=1, max_length=1000)
    resource_type: Literal["DOCS", "VIDEO", "REPO", "GUIDE", "TOOL"] = "DOCS"
    description: str = Field(default="", max_length=1000)

    @field_validator("url")
    @classmethod
    def _valid_url(cls, v: str) -> str:
        res = _validate_http_url(v, "URL")
        if not res:
            raise ValueError("URL is required")
        return res


class DailyStandupIn(BaseModel):
    tasks_summary: str = Field(min_length=2, max_length=2000)
    is_blocked: bool = False
    blockers: str | None = Field(default=None, max_length=1000)
    hours_spent: float | None = Field(default=None, ge=0, le=24)


class ClubScheduleIn(BaseModel):
    date: str  # YYYY-MM-DD
    is_active: bool = True
    reason: str | None = Field(default=None, max_length=200)


class PersonalTodoIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    tag: str = Field(default="Personal", max_length=40)
    priority: Literal["LOW", "MEDIUM", "HIGH"] = "MEDIUM"
    due_date: str | None = None


class PersonalTodoPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    completed: bool | None = None
    tag: str | None = Field(default=None, max_length=40)
    priority: Literal["LOW", "MEDIUM", "HIGH"] | None = None
    due_date: str | None = None


class PortfolioPatch(BaseModel):
    bio: str | None = Field(default=None, max_length=500)
    linkedin_url: str | None = Field(default=None, max_length=300)
    skills: list[str] = []
    is_portfolio_public: bool = True

    @field_validator("linkedin_url")
    @classmethod
    def _valid_linkedin(cls, v: str | None) -> str | None:
        return _validate_http_url(v, "LinkedIn URL")

