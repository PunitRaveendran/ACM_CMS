import secrets
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import policies
from ..core.config import settings
from ..core.db import get_db
from ..core.rate_limit import login_limiter
from ..core.security import (create_access_token, create_refresh_token, decode_refresh_token,
                             hash_password, verify_password)
from ..deps import get_session_user
from ..enums import AccountStatus, GlobalRole
from ..models import User
from ..schemas import LoginIn, MePatch, PasswordChangeIn, SignupIn
from ..serializers import user_out
from ..services.audit import audit

router = APIRouter(tags=["auth"])


def me_out(db: Session, u: User) -> dict:
    d = user_out(u)
    d["must_change_password"] = u.must_change_password
    d["is_officer"] = policies.is_officer(u)
    d["can_administer_accounts"] = policies.can_administer_accounts(u)
    d["led_sig_ids"] = sorted(str(s) for s in policies.led_sig_ids(db, u))
    return d


def _set_cookie(response: Response, user: User) -> None:
    refresh_max_age = settings.refresh_token_days * 86400
    response.set_cookie(
        "access_token",
        create_access_token(user.id),
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        max_age=settings.access_token_minutes * 60,
    )
    response.set_cookie(
        "refresh_token",
        create_refresh_token(user.id),
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        max_age=refresh_max_age,
    )
    csrf_token = secrets.token_urlsafe(32)
    response.set_cookie(
        "csrf_token",
        csrf_token,
        httponly=False,
        samesite="lax",
        secure=settings.cookie_secure,
        max_age=refresh_max_age,
    )


@router.post("/auth/signup", status_code=201)
def signup(body: SignupIn, response: Response, db: Session = Depends(get_db)):
    """Everyone signs up as a plain Member. Officers grant any other role afterwards."""
    user = User(full_name=body.full_name.strip(), email=body.email.lower(),
                roll_number=(body.roll_number or "").strip().upper() or None,
                semester=body.semester, password_hash=hash_password(body.password),
                global_role=GlobalRole.MEMBER, status=AccountStatus.ACTIVE)
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That email or roll number is already registered")
    audit(db, user.id, "user.signup", "user", user.id)
    user.last_login_at = datetime.now(timezone.utc)
    db.commit()
    _set_cookie(response, user)
    return me_out(db, user)


@router.post("/auth/login")
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    login_limiter.check(request, body.email)
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if not user or not verify_password(body.password, user.password_hash):
        login_limiter.record_failure(request, body.email)
        raise HTTPException(401, "Wrong email or password")
    if user.status in (AccountStatus.REMOVED, AccountStatus.INACTIVE):
        raise HTTPException(403, "This account is not active. Contact a club officer.")
    login_limiter.record_success(request, body.email)
    user.last_login_at = datetime.now(timezone.utc)
    db.commit()
    _set_cookie(response, user)
    return me_out(db, user)


@router.post("/auth/refresh")
def refresh_session(request: Request, response: Response, db: Session = Depends(get_db)):
    """Rotate refresh token and issue a fresh short-lived access token."""
    raw_refresh = request.cookies.get("refresh_token")
    uid = decode_refresh_token(raw_refresh) if raw_refresh else None
    user = db.get(User, uid) if uid else None
    if not user or user.status in (AccountStatus.REMOVED, AccountStatus.INACTIVE):
        response.delete_cookie("access_token")
        response.delete_cookie("refresh_token")
        response.delete_cookie("csrf_token")
        raise HTTPException(401, "Session expired. Please sign in again.")
    _set_cookie(response, user)
    return me_out(db, user)


@router.post("/auth/logout")
def logout(response: Response):
    response.delete_cookie("access_token")
    response.delete_cookie("refresh_token")
    response.delete_cookie("csrf_token")
    return {"ok": True}


@router.get("/me")
def me(db: Session = Depends(get_db), user: User = Depends(get_session_user)):
    return me_out(db, user)


@router.patch("/me")
def update_me(body: MePatch, db: Session = Depends(get_db), user: User = Depends(get_session_user)):
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(user, k, v)
    db.commit()
    return me_out(db, user)


@router.post("/me/password")
def change_password(body: PasswordChangeIn, db: Session = Depends(get_db),
                    user: User = Depends(get_session_user)):
    if not verify_password(body.current, user.password_hash):
        raise HTTPException(400, "Current password is wrong")
    if verify_password(body.new, user.password_hash):
        raise HTTPException(400, "Choose a password different from the temporary one")
    user.password_hash = hash_password(body.new)
    user.must_change_password = False
    audit(db, user.id, "user.password_changed", "user", user.id)
    db.commit()
    return {"ok": True}
