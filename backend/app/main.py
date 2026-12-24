import asyncio
import secrets
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .core.config import settings
from .core.db import SessionLocal, init_schema
from .routers import (admin, announcements, auth, calendar, github, leaderboard,
                      learning, notifications, portfolio, positions, reports, schedule,
                      sigs, standups, tasks, todos, users)
from .services.bus import bus
from .services.reminders import run_reminders

CSRF_EXEMPT_PATHS = {"/api/auth/login", "/api/auth/signup"}


def _reminder_job():
    with SessionLocal() as db:
        run_reminders(db)


@asynccontextmanager
async def lifespan(app: FastAPI):
    bus.set_loop(asyncio.get_running_loop())
    init_schema()  # applies db/schema.sql on an empty database
    scheduler = None
    if settings.scheduler_enabled:
        from apscheduler.schedulers.background import BackgroundScheduler
        scheduler = BackgroundScheduler()
        scheduler.add_job(_reminder_job, "interval", minutes=15, id="reminders")
        scheduler.start()
    yield
    if scheduler:
        scheduler.shutdown(wait=False)


app = FastAPI(title="ACM Student Tracker", version="0.1.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def csrf_protect(request: Request, call_next):
    if (
        settings.csrf_enabled
        and request.method in ("POST", "PATCH", "PUT", "DELETE")
        and request.url.path not in CSRF_EXEMPT_PATHS
        and ("access_token" in request.cookies or "refresh_token" in request.cookies)
        and not request.headers.get("authorization", "").lower().startswith("bearer ")
    ):
        cookie_token = request.cookies.get("csrf_token", "")
        header_token = request.headers.get("x-csrf-token", "")
        if not cookie_token or not header_token or not secrets.compare_digest(cookie_token, header_token):
            return JSONResponse({"detail": "CSRF token missing or invalid"}, status_code=403)
    return await call_next(request)

for r in (auth.router, users.router, sigs.router, learning.router, tasks.router, calendar.router,
          notifications.router, positions.router, admin.router, announcements.router,
          leaderboard.router, github.router, standups.router, schedule.router,
          reports.router, portfolio.router, todos.router):
    app.include_router(r, prefix="/api")


@app.get("/api/health")
def health():
    return {"status": "ok"}
