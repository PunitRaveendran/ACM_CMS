import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.rate_limit import login_limiter
from app.main import app
from app.schemas import PortfolioPatch, SubmissionIn
from app.seed import DEMO_PASSWORD


def test_submission_proof_url_validation():
    # Valid URLs
    s1 = SubmissionIn(note="Valid submission", proof_url="https://github.com/acm/project")
    assert s1.proof_url == "https://github.com/acm/project"

    s2 = SubmissionIn(note="Valid HTTP", proof_url="http://demo.example.org/path?q=1")
    assert s2.proof_url == "http://demo.example.org/path?q=1"

    # None or empty
    s3 = SubmissionIn(note="Note only", proof_url=None)
    assert s3.proof_url is None

    s4 = SubmissionIn(note="Note only empty", proof_url="   ")
    assert s4.proof_url is None

    # Invalid scheme or javascript XSS
    with pytest.raises(ValueError):
        SubmissionIn(note="test", proof_url="javascript:alert(1)")

    with pytest.raises(ValueError):
        SubmissionIn(note="test", proof_url="data:text/html,bad")

    # Missing netloc / malformed
    with pytest.raises(ValueError):
        SubmissionIn(note="test", proof_url="http://")

    with pytest.raises(ValueError):
        SubmissionIn(note="test", proof_url="https://invalid domain with spaces.com")


def test_login_rate_limiting():
    client = TestClient(app)
    login_limiter.reset()

    # Attempt 5 wrong logins
    for _ in range(5):
        r = client.post("/api/auth/login", json={"email": "victim@example.com", "password": "WrongPassword!"})
        assert r.status_code == 401

    # 6th attempt should be blocked by 429 Too Many Requests
    r_blocked = client.post("/api/auth/login", json={"email": "victim@example.com", "password": "WrongPassword!"})
    assert r_blocked.status_code == 429
    assert "Too many failed login attempts" in r_blocked.json()["detail"]

    # Reset limiter
    login_limiter.reset()


def test_refresh_token_rotation_and_logout():
    client = TestClient(app)
    r = client.post("/api/auth/login", json={"email": "ai.member1@acm.demo", "password": DEMO_PASSWORD})
    assert r.status_code == 200
    assert "access_token" in client.cookies
    assert "refresh_token" in client.cookies
    assert "csrf_token" in client.cookies

    # A refresh token cannot be used as an access bearer token
    refresh_jwt = client.cookies.get("refresh_token")
    bad = TestClient(app).get("/api/me", headers={"Authorization": f"Bearer {refresh_jwt}"})
    assert bad.status_code == 401

    # Dropping access_token mimics 30-min expiry; refresh endpoint restores access
    client.cookies.delete("access_token")
    r_ref = client.post("/api/auth/refresh")
    assert r_ref.status_code == 200
    assert "access_token" in client.cookies
    assert client.get("/api/me").status_code == 200

    # Logout clears cookies and blocks further refresh
    assert client.post("/api/auth/logout").status_code == 200
    assert client.post("/api/auth/refresh").status_code == 401


def test_csrf_protection_middleware(login):
    c = login("ai.member1@acm.demo")
    csrf = c.cookies.get("csrf_token")
    assert csrf

    prev = settings.csrf_enabled
    settings.csrf_enabled = True
    try:
        # Missing CSRF header must be rejected on mutating requests
        r_missing = c.post("/api/todos", json={"title": "Test CSRF"})
        assert r_missing.status_code == 403

        # Wrong CSRF header must be rejected
        r_wrong = c.post("/api/todos", json={"title": "Test CSRF"}, headers={"X-CSRF-Token": "wrong"})
        assert r_wrong.status_code == 403

        # Matching CSRF header succeeds
        r_ok = c.post("/api/todos", json={"title": "Valid CSRF"}, headers={"X-CSRF-Token": csrf})
        assert r_ok.status_code == 201
    finally:
        settings.csrf_enabled = prev


def test_portfolio_url_validation_and_privacy(login):
    with pytest.raises(ValueError):
        PortfolioPatch(linkedin_url="javascript:alert(1)")

    valid = PortfolioPatch(linkedin_url="https://linkedin.com/in/acm-member")
    assert valid.linkedin_url == "https://linkedin.com/in/acm-member"

    member = login("ai.member1@acm.demo")
    me = member.get("/api/me").json()

    # Private portfolio must return 403 to public requests
    r_patch = member.patch("/api/me/portfolio", json={"is_portfolio_public": False, "skills": []})
    assert r_patch.status_code == 200

    public_client = TestClient(app)
    r_pub = public_client.get(f"/api/portfolio/{me['id']}")
    assert r_pub.status_code == 403


