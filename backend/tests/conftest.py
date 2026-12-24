"""Tests run against a real PostgreSQL database (the schema uses enums, citext and partial unique
indexes, so SQLite would not be a faithful stand-in).

    export TEST_DATABASE_URL=postgresql+psycopg://acm:acm@localhost:5432/acm_test

That database is WIPED at the start of every test session. Use a dedicated one.
"""
import os

import pytest

URL = os.environ.get("TEST_DATABASE_URL")
if not URL:
    raise pytest.UsageError("Set TEST_DATABASE_URL to a dedicated, disposable PostgreSQL database.")

os.environ["DATABASE_URL"] = URL
os.environ["SCHEDULER_ENABLED"] = "false"
os.environ["SECRET_KEY"] = "test-secret-key-for-pytest-only-0123456789"
os.environ.setdefault("CSRF_ENABLED", "false")

from argon2 import PasswordHasher  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select, text  # noqa: E402

from app.core import security  # noqa: E402

security._ph = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)  # fast hashing for tests

from app.core.db import SessionLocal, engine, init_schema  # noqa: E402
from app.main import app  # noqa: E402
from app.models import User  # noqa: E402
from app.seed import DEMO_PASSWORD, seed_core, seed_demo  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def _schema():
    with engine.begin() as c:
        c.execute(text("drop schema public cascade"))
        c.execute(text("create schema public"))
    init_schema()


@pytest.fixture(autouse=True)
def _fresh_data(_schema):
    with engine.begin() as c:
        c.execute(text("truncate users, sigs restart identity cascade"))
    with SessionLocal() as db:
        seed_demo(db, seed_core(db))
    with engine.begin() as c:                      # most tests are not about the first-login password change
        c.execute(text("update users set must_change_password = false"))


@pytest.fixture
def db():
    with SessionLocal() as s:
        yield s


@pytest.fixture
def login():
    def _login(email: str, password: str = DEMO_PASSWORD) -> TestClient:
        c = TestClient(app)
        r = c.post("/api/auth/login", json={"email": email, "password": password})
        assert r.status_code == 200, r.text
        return c
    return _login


@pytest.fixture
def uid(db):
    def _uid(email: str) -> str:
        return str(db.scalar(select(User.id).where(User.email == email)))
    return _uid


@pytest.fixture
def sig_id():
    def _sig(client: TestClient, name: str) -> str:
        return next(s["id"] for s in client.get("/api/sigs").json() if s["name"] == name)
    return _sig
