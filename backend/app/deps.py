from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from .core.db import get_db
from .core.security import decode_token
from .enums import AccountStatus, GlobalRole
from .models import User
from . import policies


def get_session_user(request: Request, db: Session = Depends(get_db)) -> User:
    """The logged-in user, even if they still have to change a temporary password."""
    token = request.cookies.get("access_token")
    if not token:
        auth = request.headers.get("authorization", "")
        if auth.lower().startswith("bearer "):
            token = auth[7:]
    uid = decode_token(token) if token else None
    user = db.get(User, uid) if uid else None
    if not user or user.status in (AccountStatus.REMOVED, AccountStatus.INACTIVE):
        raise HTTPException(401, "Not logged in")
    return user


def get_current_user(user: User = Depends(get_session_user)) -> User:
    """Normal endpoints: blocked until a temporary password has been replaced."""
    if user.must_change_password:
        raise HTTPException(403, "PASSWORD_CHANGE_REQUIRED")
    return user


def require_chair(user: User = Depends(get_current_user)) -> User:
    if user.global_role != GlobalRole.CHAIRPERSON:
        raise HTTPException(403, "Only the Chairperson can do that")
    return user


def require_officer(user: User = Depends(get_current_user)) -> User:
    if not policies.is_officer(user):
        raise HTTPException(403, "Officers only")
    return user


def require_account_admin(user: User = Depends(get_current_user)) -> User:
    if not policies.can_administer_accounts(user):
        raise HTTPException(403, "Officers or the Webmaster only")
    return user
