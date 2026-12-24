import pytest


def test_announcements_flow(login):
    officer = login("secretary@acm.demo")
    member = login("ai.member1@acm.demo")

    # Member cannot create announcement (403)
    res = member.post(
        "/api/announcements",
        json={"title": "Hacked", "content": "Member announcement"},
    )
    assert res.status_code == 403

    # Officer can create announcement
    res = officer.post(
        "/api/announcements",
        json={
            "title": "ACM Annual Hackathon 2026",
            "content": "Registrations are now open for all SIG tracks!",
            "urgency": "EVENT",
            "pinned": True,
        },
    )
    assert res.status_code == 201
    ann = res.json()
    assert ann["title"] == "ACM Annual Hackathon 2026"
    assert ann["urgency"] == "EVENT"
    assert ann["pinned"] is True
    ann_id = ann["id"]

    # Member can view announcements
    res = member.get("/api/announcements")
    assert res.status_code == 200
    items = res.json()
    assert any(a["id"] == ann_id for a in items)

    # Officer can delete announcement
    del_res = officer.delete(f"/api/announcements/{ann_id}")
    assert del_res.status_code == 204


def test_leaderboard_endpoint(login):
    member = login("ai.member1@acm.demo")
    res = member.get("/api/leaderboard")
    assert res.status_code == 200
    data = res.json()
    assert "leaderboard" in data
    assert "available_badges" in data
    assert len(data["available_badges"]) >= 6
    assert isinstance(data["leaderboard"], list)


def test_github_preview_endpoint(login):
    member = login("ai.member1@acm.demo")
    # Valid pull request url
    res = member.get(
        "/api/github/preview",
        params={"url": "https://github.com/facebook/react/pull/28000"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["valid"] is True
    assert data["owner"] == "facebook"
    assert data["repo"] == "react"
    assert data["kind"] == "pull_request"
    assert data["number_or_sha"] == "28000"

    # Non-github url returns valid=False
    res2 = member.get(
        "/api/github/preview",
        params={"url": "https://google.com/search"},
    )
    assert res2.status_code == 200
    assert res2.json()["valid"] is False


def test_standups_and_broadcast_flow(login):
    member = login("ai.member1@acm.demo")

    # Check today standup initial state
    res = member.get("/api/standups/today")
    assert res.status_code == 200
    data = res.json()
    assert "streak" in data
    assert "is_club_active" in data

    # Submit today's standup
    post_res = member.post(
        "/api/standups",
        json={
            "tasks_summary": "Trained ResNet model and reviewed SIG documentation.",
            "is_blocked": False,
            "blockers": None,
            "hours_spent": 2.5,
        },
    )
    assert post_res.status_code == 200
    st_data = post_res.json()
    assert st_data["standup"]["tasks_summary"].startswith("Trained ResNet")
    assert st_data["streak"] >= 1

    # Feed check
    feed_res = member.get("/api/standups/feed")
    assert feed_res.status_code == 200
    feed = feed_res.json()
    assert feed["submitted_count"] >= 1

    # WhatsApp broadcast test for Leads
    lead = login("ai.lead@acm.demo")
    wa_res = lead.get("/api/standups/whatsapp-broadcast")
    assert wa_res.status_code == 200
    wa_data = wa_res.json()
    assert "wa_url" in wa_data
    assert "https://wa.me/?text=" in wa_data["wa_url"]


def test_schedule_active_days(login):
    officer = login("secretary@acm.demo")
    member = login("ai.member1@acm.demo")

    # Member cannot modify schedule
    res = member.post(
        "/api/schedule",
        json={"date": "2026-12-25", "is_active": False, "reason": "Christmas Holiday"},
    )
    assert res.status_code == 403

    # Officer can set inactive day
    res = officer.post(
        "/api/schedule",
        json={"date": "2026-12-25", "is_active": False, "reason": "Christmas Holiday"},
    )
    assert res.status_code == 200
    assert res.json()["is_active"] is False
    assert res.json()["reason"] == "Christmas Holiday"

    # Member sees schedule
    sched_res = member.get("/api/schedule")
    assert sched_res.status_code == 200
    items = sched_res.json()
    assert any(s["date"] == "2026-12-25" and s["is_active"] is False for s in items)

    # Officer resets schedule
    del_res = officer.delete("/api/schedule/2026-12-25")
    assert del_res.status_code == 200


def test_personal_todos_flow(login):
    member = login("ai.member1@acm.demo")

    # Create personal todo
    res = member.post(
        "/api/todos",
        json={
            "title": "Study PyTorch tensors chapter 3",
            "tag": "Learning",
            "priority": "HIGH",
            "due_date": "2026-11-20",
        },
    )
    assert res.status_code == 201
    todo = res.json()
    assert todo["title"] == "Study PyTorch tensors chapter 3"
    assert todo["completed"] is False
    todo_id = todo["id"]

    # Toggle complete
    patch_res = member.patch(
        f"/api/todos/{todo_id}",
        json={"completed": True},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["completed"] is True

    # Promote to official task
    promote_res = member.post(f"/api/todos/{todo_id}/promote")
    assert promote_res.status_code == 200
    assert "task_id" in promote_res.json()


def test_monthly_reports(login):
    member = login("ai.member1@acm.demo")
    res = member.get("/api/reports/monthly", params={"month": "2026-11"})
    assert res.status_code == 200
    data = res.json()
    assert "summary" in data
    assert "roster_breakdown" in data
    assert "top_performers" in data
    assert "period" in data
    assert data["month"] == "2026-11"


def test_public_portfolio(login):
    from fastapi.testclient import TestClient
    from app.main import app

    member = login("ai.member1@acm.demo")

    # Update portfolio details
    patch_res = member.patch(
        "/api/me/portfolio",
        json={
            "bio": "AI Enthusiast & Deep Learning Explorer",
            "linkedin_url": "https://linkedin.com/in/acm-student",
            "skills": ["PyTorch", "FastAPI", "React", "Python"],
            "is_portfolio_public": True,
        },
    )
    assert patch_res.status_code == 200

    # Get my profile to know ID
    me = member.get("/api/me").json()
    member_id = me["id"]

    # Unauthenticated client accesses public portfolio
    public_client = TestClient(app)
    res = public_client.get(f"/api/portfolio/{member_id}")
    assert res.status_code == 200
    portfolio = res.json()
    assert portfolio["full_name"] == me["full_name"]
    assert portfolio["bio"] == "AI Enthusiast & Deep Learning Explorer"
    assert "PyTorch" in portfolio["skills"]
    assert "stats" in portfolio
    assert "badges" in portfolio

