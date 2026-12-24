"""Create the four SIGs, their starter learning paths and the first Chairperson.

    python -m app.seed            # production-safe: SIGs, paths, chair only
    python -m app.seed --demo     # also adds demo officers, leads, members, tasks and events
"""
import sys
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from .core.config import settings
from .core.db import SessionLocal, init_schema
from .core.security import hash_password
from .enums import (GlobalRole, MembershipStatus, ProgressMode, ReviewStatus, SigRole, TaskPriority,
                    TaskStatus)
from .models import (CalendarEvent, ChecklistItem, Deliverable, LearningPath, Sig, SigMembership,
                     Submission, Task, Topic, User)

DEMO_PASSWORD = "Passw0rd!"

SIGS = {
    "Artificial Intelligence": ("AI", "#6366f1", "Machine learning, deep learning and applied AI."),
    "Cyber Security": ("CYBER", "#ef4444", "Security research, forensics and cryptography."),
    "Web and App Development": ("WEBAPP", "#10b981", "Web, mobile and backend engineering."),
    "Game Dev (Glitch)": ("GAMEDEV", "#f59e0b", "Game design and development."),
}

PATHS = {
    "Artificial Intelligence": {"Core AI path": ["ML", "DL", "LSTM / GRU", "Transformers"]},
    "Cyber Security": {
        "Web Security": ["HTTP and the web", "OWASP Top 10", "Burp Suite basics", "Bug bounty methodology"],
        "Cyber Forensics": ["Disk and memory basics", "Log analysis", "Evidence handling", "Incident reports"],
        "Cryptography": ["Classical ciphers", "Symmetric crypto", "Public-key crypto", "Hashes and signatures"],
    },
    "Web and App Development": {"Full-stack path": ["HTML / CSS / JS", "React", "APIs and databases", "Deployment"]},
    "Game Dev (Glitch)": {"Game dev path": ["Game loop and engines", "2D gameplay", "Art and audio", "Shipping a jam game"]},
}


def seed_core(db: Session) -> dict[str, Sig]:
    sigs = {}
    for name, (domain, color, desc) in SIGS.items():
        s = db.scalar(select(Sig).where(Sig.name == name)) or Sig(name=name)
        s.domain, s.color, s.description = domain, color, desc
        db.add(s)
        sigs[name] = s
    db.flush()
    for sig_name, paths in PATHS.items():
        for path_name, topics in paths.items():
            exists = db.scalar(select(LearningPath).where(
                LearningPath.sig_id == sigs[sig_name].id, LearningPath.name == path_name))
            if exists:
                continue
            p = LearningPath(sig_id=sigs[sig_name].id, name=path_name)
            p.topics = [Topic(title=t, position=i + 1) for i, t in enumerate(topics)]
            db.add(p)
    if not db.scalar(select(User).where(User.global_role == GlobalRole.CHAIRPERSON)):
        db.add(User(full_name=settings.seed_chair_name, email=settings.seed_chair_email.lower(),
                    password_hash=hash_password(settings.seed_chair_password),
                    global_role=GlobalRole.CHAIRPERSON, must_change_password=True))
    db.commit()
    return sigs


def _user(db, name, email, role=GlobalRole.MEMBER, semester=3, roll=None):
    u = db.scalar(select(User).where(User.email == email))
    if u:
        return u
    u = User(full_name=name, email=email, global_role=role, semester=semester, roll_number=roll,
             password_hash=hash_password(DEMO_PASSWORD))
    db.add(u)
    db.flush()
    return u


def _join(db, user, sig, role=SigRole.MEMBER, status=MembershipStatus.APPROVED):
    m = db.scalar(select(SigMembership).where(SigMembership.user_id == user.id, SigMembership.sig_id == sig.id))
    if not m:
        db.add(SigMembership(user_id=user.id, sig_id=sig.id, role=role, status=status))


def seed_demo(db: Session, sigs: dict[str, Sig]) -> None:
    now = datetime.now(timezone.utc)
    chair = db.scalar(select(User).where(User.global_role == GlobalRole.CHAIRPERSON))
    _user(db, "Sneha Menon", "secretary@acm.demo", GlobalRole.SECRETARY, 7)
    _user(db, "Arjun Pillai", "vc1@acm.demo", GlobalRole.VICE_CHAIR, 7)
    _user(db, "Divya Nair", "vc2@acm.demo", GlobalRole.VICE_CHAIR, 7)
    _user(db, "Rahul Varma", "treasurer@acm.demo", GlobalRole.TREASURER, 5)
    _user(db, "Web Master", "webmaster@acm.demo", GlobalRole.WEBMASTER, 5)

    people = {}
    for key, name in (("AI", "Artificial Intelligence"), ("CY", "Cyber Security"),
                      ("WA", "Web and App Development"), ("GD", "Game Dev (Glitch)")):
        sig = sigs[name]
        lead = _user(db, f"{key} Lead", f"{key.lower()}.lead@acm.demo", semester=5, roll=f"LEAD-{key}")
        co = _user(db, f"{key} Co-Lead", f"{key.lower()}.colead@acm.demo", semester=5, roll=f"COLEAD-{key}")
        _join(db, lead, sig, SigRole.LEAD)
        _join(db, co, sig, SigRole.CO_LEAD)
        mems = []
        for i in range(1, 4):
            m = _user(db, f"{key} Member {i}", f"{key.lower()}.member{i}@acm.demo",
                      semester=3 if i < 3 else 1, roll=f"MEM-{key}-{i}")
            _join(db, m, sig)
            mems.append(m)
        people[key] = (sig, lead, co, mems)
    db.flush()

    # A pending join request for the AI Lead to approve.
    newbie = _user(db, "New Joiner", "new.joiner@acm.demo", semester=1, roll="NEW-1")
    _join(db, newbie, sigs["Artificial Intelligence"], status=MembershipStatus.PENDING)

    if db.scalar(select(Task.id).limit(1)):
        db.commit()
        return

    sig, lead, co, mems = people["AI"]
    ml_topic = db.scalar(select(Topic).join(LearningPath).where(LearningPath.sig_id == sig.id, Topic.title == "ML"))
    d = Deliverable(sig_id=sig.id, created_by=lead.id, title="Linear regression from scratch",
                    description="Implement gradient descent with NumPy and plot the loss curve.",
                    priority=TaskPriority.HIGH, due_at=now + timedelta(days=5))
    db.add(d)
    db.flush()
    made = []
    for m in mems:
        t = Task(sig_id=sig.id, deliverable_id=d.id, assignee_id=m.id, created_by=lead.id, topic_id=ml_topic.id,
                 title=d.title, description=d.description, priority=d.priority, due_at=d.due_at,
                 progress_mode=ProgressMode.CHECKLIST)
        t.checklist = [ChecklistItem(title=x, position=i) for i, x in enumerate(
            ["Read the notes", "Write the cost function", "Implement gradient descent", "Plot the loss"])]
        db.add(t)
        made.append(t)
    db.flush()
    # Member 1 has started; member 2 submitted proof and waits for review; member 3 is overdue.
    made[0].status, made[0].progress = TaskStatus.IN_PROGRESS, 50
    made[0].checklist[0].is_completed = made[0].checklist[1].is_completed = True
    made[1].status = TaskStatus.SUBMITTED
    made[1].progress = 100
    for c in made[1].checklist:
        c.is_completed = True
    db.add(Submission(task_id=made[1].id, author_id=mems[1].id, note="Notebook with the loss plot.",
                      proof_url="https://github.com/example/linear-regression", review_status=ReviewStatus.PENDING))
    made[2].due_at = now - timedelta(days=1)

    sig_cy, lead_cy, _, mems_cy = people["CY"]
    db.add(Task(sig_id=sig_cy.id, assignee_id=mems_cy[0].id, created_by=lead_cy.id,
                title="Solve 3 beginner CTF challenges", priority=TaskPriority.MEDIUM,
                due_at=now + timedelta(days=9)))
    db.add(CalendarEvent(sig_id=None, title="General body meeting", description="All SIGs, main seminar hall.",
                         starts_at=now + timedelta(days=3, hours=2), created_by=chair.id))
    db.add(CalendarEvent(sig_id=sig.id, title="AI SIG review day", event_type="REVIEW",
                         starts_at=now + timedelta(days=6), created_by=lead.id))
    db.commit()


def main() -> None:
    init_schema()
    with SessionLocal() as db:
        sigs = seed_core(db)
        if "--demo" in sys.argv:
            seed_demo(db, sigs)
            print(f"Demo data added. Demo logins use password {DEMO_PASSWORD!r}, e.g. ai.lead@acm.demo, "
                  "ai.member1@acm.demo, secretary@acm.demo, webmaster@acm.demo")
        print(f"Chairperson login: {settings.seed_chair_email} / {settings.seed_chair_password}  (temporary: you will be asked to choose a new password at first sign-in)")


if __name__ == "__main__":
    main()
