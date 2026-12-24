import time
from collections import defaultdict
from threading import Lock

from fastapi import HTTPException, Request

from .config import settings


class LoginRateLimiter:
    """Sliding-window in-memory rate limiter for login attempts.

    Limits consecutive failed attempts per IP and per (IP, email) pair.
    """

    def __init__(self, max_attempts: int = 5, window_seconds: int = 300):
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._lock = Lock()
        self._attempts: dict[str, list[float]] = defaultdict(list)

    def _clean(self, key: str, now: float) -> list[float]:
        cutoff = now - self.window_seconds
        valid = [t for t in self._attempts[key] if t > cutoff]
        self._attempts[key] = valid
        return valid

    def check(self, request: Request, email: str) -> None:
        if not getattr(settings, "rate_limiting_enabled", True):
            return

        client_ip = request.client.host if request.client else "unknown"
        key_ip = f"ip:{client_ip}"
        key_user = f"user:{client_ip}:{email.lower().strip()}"
        now = time.time()

        with self._lock:
            attempts_ip = self._clean(key_ip, now)
            attempts_user = self._clean(key_user, now)

            # Max 5 failed attempts per user, max 20 per IP to protect entire subnet
            if len(attempts_user) >= self.max_attempts or len(attempts_ip) >= self.max_attempts * 4:
                raise HTTPException(
                    status_code=429,
                    detail="Too many failed login attempts. Please wait 5 minutes before trying again.",
                )

    def record_failure(self, request: Request, email: str) -> None:
        if not getattr(settings, "rate_limiting_enabled", True):
            return

        client_ip = request.client.host if request.client else "unknown"
        key_ip = f"ip:{client_ip}"
        key_user = f"user:{client_ip}:{email.lower().strip()}"
        now = time.time()

        with self._lock:
            self._attempts[key_ip].append(now)
            self._attempts[key_user].append(now)

    def record_success(self, request: Request, email: str) -> None:
        if not getattr(settings, "rate_limiting_enabled", True):
            return

        client_ip = request.client.host if request.client else "unknown"
        key_user = f"user:{client_ip}:{email.lower().strip()}"

        with self._lock:
            self._attempts.pop(key_user, None)

    def reset(self) -> None:
        with self._lock:
            self._attempts.clear()


login_limiter = LoginRateLimiter()

