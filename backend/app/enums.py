import enum


class GlobalRole(str, enum.Enum):
    CHAIRPERSON = "CHAIRPERSON"
    VICE_CHAIR = "VICE_CHAIR"
    SECRETARY = "SECRETARY"
    TREASURER = "TREASURER"
    WEBMASTER = "WEBMASTER"
    MEMBER = "MEMBER"


class AccountStatus(str, enum.Enum):
    ACTIVE = "ACTIVE"
    INACTIVE = "INACTIVE"
    ALUMNI = "ALUMNI"
    REMOVED = "REMOVED"


class SigRole(str, enum.Enum):
    LEAD = "LEAD"
    CO_LEAD = "CO_LEAD"
    MEMBER = "MEMBER"


class MembershipStatus(str, enum.Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"


class TaskPriority(str, enum.Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"


class TaskStatus(str, enum.Enum):
    TODO = "TODO"
    IN_PROGRESS = "IN_PROGRESS"
    SUBMITTED = "SUBMITTED"
    DONE = "DONE"


class ProgressMode(str, enum.Enum):
    MANUAL = "MANUAL"
    CHECKLIST = "CHECKLIST"


class ReviewStatus(str, enum.Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    CHANGES_REQUESTED = "CHANGES_REQUESTED"


class EventType(str, enum.Enum):
    SESSION = "SESSION"
    REVIEW = "REVIEW"
    EVENT = "EVENT"
    OTHER = "OTHER"


class TopicState(str, enum.Enum):
    NOT_STARTED = "NOT_STARTED"
    IN_PROGRESS = "IN_PROGRESS"
    DONE = "DONE"


class PositionKind(str, enum.Enum):
    SIG_LEAD = "SIG_LEAD"
    SIG_CO_LEAD = "SIG_CO_LEAD"
    VICE_CHAIR = "VICE_CHAIR"
    SECRETARY = "SECRETARY"
    TREASURER = "TREASURER"
    WEBMASTER = "WEBMASTER"
