import uuid
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

from .config import settings

_ph = PasswordHasher()
ALGO = "HS256"

# Access tokens are short-lived (default 30 min). Refresh tokens are long-lived
# (default 7 days) and stored in a separate httpOnly cookie.
REFRESH_TOKEN_DAYS = 7


def hash_password(password: str) -> str:
    return _ph.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    try:
        return _ph.verify(hashed, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def create_access_token(user_id: uuid.UUID) -> str:
    exp = datetime.now(timezone.utc) + timedelta(minutes=settings.access_token_minutes)
    return jwt.encode(
        {"sub": str(user_id), "exp": exp, "type": "access"},
        settings.secret_key,
        algorithm=ALGO,
    )


# Keep the old name as an alias so existing call-sites don't break.
def create_token(user_id: uuid.UUID) -> str:
    return create_access_token(user_id)


def create_refresh_token(user_id: uuid.UUID) -> str:
    exp = datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_days)
    return jwt.encode(
        {"sub": str(user_id), "exp": exp, "type": "refresh"},
        settings.secret_key,
        algorithm=ALGO,
    )


def decode_token(token: str) -> uuid.UUID | None:
    """Decode an access token. Returns None on any failure."""
    try:
        data = jwt.decode(token, settings.secret_key, algorithms=[ALGO])
        # Reject refresh tokens being used as access tokens.
        if data.get("type") == "refresh":
            return None
        return uuid.UUID(data["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None


def decode_refresh_token(token: str) -> uuid.UUID | None:
    """Decode a refresh token. Returns None on any failure."""
    try:
        data = jwt.decode(token, settings.secret_key, algorithms=[ALGO])
        if data.get("type") != "refresh":
            return None
        return uuid.UUID(data["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None
