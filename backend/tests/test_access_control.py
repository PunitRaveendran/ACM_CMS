"""The privacy rules from the spec: members see only themselves, leads see only their SIG,
officers see everyone, and the Webmaster sees accounts but never work."""

AI, CYBER = "Artificial Intelligence", "Cyber Security"


def test_member_sees_only_self(login, uid):
    c = login("ai.member1@acm.demo")
    users = c.get("/api/users").json()
    assert [u["email"] for u in users] == ["ai.member1@acm.demo"]
    assert c.get(f"/api/users/{uid('ai.member2@acm.demo')}").status_code == 404
    assert c.get(f"/api/users/{uid('cy.member1@acm.demo')}").status_code == 404


def test_member_sees_only_own_tasks(login):
    c = login("ai.member1@acm.demo")
    tasks = c.get("/api/tasks").json()
    assert len(tasks) == 1 and tasks[0]["assignee_name"] == "AI Member 1"
    other = login("ai.member2@acm.demo").get("/api/tasks").json()[0]["id"]
    assert c.get(f"/api/tasks/{other}").status_code == 404
    assert c.patch(f"/api/tasks/{other}", json={"progress": 10}).status_code == 404


def test_member_cannot_use_admin_endpoints(login, uid):
    c = login("ai.member1@acm.demo")
    assert c.get("/api/audit").status_code == 403
    assert c.get("/api/admin/roster.csv").status_code == 403
    assert c.get("/api/admin/accounts").status_code == 403
    assert c.delete(f"/api/users/{uid('ai.member2@acm.demo')}").status_code == 403
    assert c.patch(f"/api/users/{uid('ai.member2@acm.demo')}", json={"status": "INACTIVE"}).status_code == 403
    assert c.get("/api/stats").status_code == 403


def test_lead_sees_only_own_sig(login, sig_id):
    c = login("ai.lead@acm.demo")
    emails = {u["email"] for u in c.get("/api/users").json()}
    assert "ai.member1@acm.demo" in emails and "ai.colead@acm.demo" in emails
    assert not any(e.startswith(("cy.", "wa.", "gd.")) for e in emails)
    assert c.get(f"/api/sigs/{sig_id(c, AI)}/members").status_code == 200
    assert c.get(f"/api/sigs/{sig_id(c, CYBER)}/members").status_code == 403
    assert all(t["sig_name"] == AI for t in c.get("/api/tasks").json())


def test_colead_has_same_scope_as_lead(login, sig_id):
    c = login("ai.colead@acm.demo")
    assert c.get(f"/api/sigs/{sig_id(c, AI)}/members").status_code == 200
    assert c.get(f"/api/sigs/{sig_id(c, CYBER)}/members").status_code == 403


def test_officers_see_everyone(login):
    clients = [login("secretary@acm.demo"), login("vc1@acm.demo"), login("chair@acm-tracker.org", "ChangeMe123!")]
    for c in clients:
        assert len(c.get("/api/users").json()) > 20
        assert c.get("/api/audit").status_code == 200
        assert c.get("/api/admin/roster.csv").status_code == 200


def test_treasurer_has_member_level_access(login):
    c = login("treasurer@acm.demo")
    assert [u["email"] for u in c.get("/api/users").json()] == ["treasurer@acm.demo"]
    assert c.get("/api/audit").status_code == 403


def test_webmaster_sees_accounts_but_not_work(login):
    c = login("webmaster@acm.demo")
    accounts = c.get("/api/admin/accounts").json()
    assert len(accounts) > 20
    assert "tasks" not in accounts[0] and "progress" not in accounts[0]
    assert [u["email"] for u in c.get("/api/users").json()] == ["webmaster@acm.demo"]
    assert c.get("/api/tasks").json() == []
    assert c.get("/api/audit").status_code == 403


def test_webmaster_can_only_create_member_accounts(login):
    c = login("webmaster@acm.demo")
    body = {"full_name": "Test Person", "email": "t.person@acm.demo", "password": "Passw0rd!"}
    assert c.post("/api/admin/users", json={**body, "global_role": "SECRETARY"}).status_code == 403
    assert c.post("/api/admin/users", json=body).status_code == 201


def test_unauthenticated_requests_are_rejected():
    from fastapi.testclient import TestClient
    from app.main import app
    c = TestClient(app)
    for path in ("/api/me", "/api/users", "/api/tasks", "/api/calendar", "/api/audit"):
        assert c.get(path).status_code == 401
