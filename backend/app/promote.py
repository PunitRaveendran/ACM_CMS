"""Give someone an authoritative position from the command line (handy for the very first set-up).

    python -m app.promote you@example.com --role CHAIRPERSON
    python -m app.promote you@example.com --role SECRETARY --force
    python -m app.promote you@example.com --sig "Artificial Intelligence" --sig-role LEAD --force

Single-seat offices (Chairperson, Secretary, Treasurer) and each SIG's Lead / Co-Lead seat can have one holder.
If the seat is taken, the command stops and tells you who holds it; add --force to move that person back to
Member. Every change is written to the audit log. The person must already have signed up.
"""
import argparse
import sys
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from .core.db import SessionLocal, init_schema
from .enums import AccountStatus, GlobalRole, MembershipStatus, SigRole
from .models import Sig, SigMembership, User
from .services.audit import audit


def promote(db, email: str, role: str | None, sig_name: str | None, sig_role: str | None, force: bool) -> list[str]:
    user = db.scalar(select(User).where(User.email == email.lower()))
    if not user or user.status == AccountStatus.REMOVED:
        raise SystemExit(f"No active account with e-mail {email}. They need to sign up first.")
    done: list[str] = []

    if role:
        new = GlobalRole(role)
        if new in (GlobalRole.CHAIRPERSON, GlobalRole.SECRETARY, GlobalRole.TREASURER):
            holders = db.scalars(select(User).where(User.global_role == new, User.id != user.id,
                                                    User.status != AccountStatus.REMOVED)).all()
            if holders and not force:
                raise SystemExit(f"{new.value.title()} is held by {holders[0].full_name} ({holders[0].email}). "
                                 "Re-run with --force to replace them (they become a Member).")
            for h in holders:
                h.global_role = GlobalRole.MEMBER
                audit(db, None, "role.changed", "user", h.id, before=new.value, after="MEMBER", via="promote script")
                done.append(f"{h.full_name} is now a Member")
            db.flush()
        elif new == GlobalRole.VICE_CHAIR:
            others = db.scalars(select(User).where(User.global_role == new, User.id != user.id,
                                                   User.status != AccountStatus.REMOVED)).all()
            if len(others) >= 2:
                raise SystemExit("There are already two Vice-Chairpersons. Change one of them first.")
        before = user.global_role.value
        user.global_role = new
        audit(db, None, "role.changed", "user", user.id, before=before, after=new.value, via="promote script")
        done.append(f"{user.full_name} is now {new.value.replace('_', ' ').title()}")

    if sig_name:
        sig = db.scalar(select(Sig).where(Sig.name == sig_name))
        if not sig:
            names = ", ".join(s.name for s in db.scalars(select(Sig)))
            raise SystemExit(f'No SIG named "{sig_name}". Choose one of: {names}')
        target = SigRole(sig_role or "MEMBER")
        if target != SigRole.MEMBER:
            holders = db.scalars(select(SigMembership).where(
                SigMembership.sig_id == sig.id, SigMembership.role == target,
                SigMembership.status == MembershipStatus.APPROVED, SigMembership.user_id != user.id)).all()
            if holders and not force:
                raise SystemExit(f"{sig.name} already has a {target.value.replace('_', '-').title()}: "
                                 f"{holders[0].user.full_name}. Re-run with --force to replace them.")
            for h in holders:
                h.role = SigRole.MEMBER
                done.append(f"{h.user.full_name} is now a plain member of {sig.name}")
            db.flush()
        elsewhere = db.scalar(select(SigMembership).where(
            SigMembership.user_id == user.id, SigMembership.sig_id != sig.id,
            SigMembership.status.in_((MembershipStatus.PENDING, MembershipStatus.APPROVED))))
        if elsewhere:
            if not force:
                raise SystemExit(f"{user.full_name} is already in {elsewhere.sig.name} (a member joins one SIG at a time). "
                                 "Re-run with --force to move them.")
            db.delete(elsewhere)
            db.flush()
            done.append(f"{user.full_name} left {elsewhere.sig.name}")
        m = db.scalar(select(SigMembership).where(SigMembership.user_id == user.id, SigMembership.sig_id == sig.id))
        if not m:
            m = SigMembership(user_id=user.id, sig_id=sig.id)
            db.add(m)
        m.role, m.status, m.decided_at = target, MembershipStatus.APPROVED, datetime.now(timezone.utc)
        audit(db, None, "membership.added", "user", user.id, sig=sig.name, role=target.value, via="promote script")
        done.append(f"{user.full_name} is now {target.value.replace('_', ' ').title()} of {sig.name}")

    if not done:
        raise SystemExit("Nothing to do. Pass --role and/or --sig with --sig-role.")
    try:
        db.commit()
    except IntegrityError as e:
        db.rollback()
        raise SystemExit(f"Could not save: that seat is already taken ({e.orig}). Try --force.")
    return done


def main() -> None:
    ap = argparse.ArgumentParser(description="Give a user an authoritative position.")
    ap.add_argument("email")
    ap.add_argument("--role", choices=[r.value for r in GlobalRole], help="club role")
    ap.add_argument("--sig", help='SIG name, e.g. "Artificial Intelligence"')
    ap.add_argument("--sig-role", choices=[r.value for r in SigRole], default="LEAD")
    ap.add_argument("--force", action="store_true", help="replace whoever currently holds the seat")
    a = ap.parse_args()
    init_schema()
    with SessionLocal() as db:
        for line in promote(db, a.email, a.role, a.sig, a.sig_role if a.sig else None, a.force):
            print("✔", line)


if __name__ == "__main__":
    main()
