"""End-to-end rules: joining a SIG, assigning work, proof of work and review, removals, hand-over."""
from datetime import datetime, timedelta, timezone

AI, CYBER = "Artificial Intelligence", "Cyber Security"


def iso(**delta):
    return (datetime.now(timezone.utc) + timedelta(**delta)).isoformat()


# ------------------------------------------------------------------ signup & membership
def test_signup_is_always_a_plain_member(login):
    from fastapi.testclient import TestClient
    from app.main import app
    c = TestClient(app)
    r = c.post("/api/auth/signup", json={"full_name": "Sam Student", "email": "sam@acm.demo",
                                         "password": "Passw0rd!", "roll_number": "am.en.u4aie24001"})
    assert r.status_code == 201
    me = r.json()
    assert me["global_role"] == "MEMBER" and me["is_officer"] is False
    assert me["roll_number"] == "AM.EN.U4AIE24001"
    dup = c.post("/api/auth/signup", json={"full_name": "Sam Again", "email": "SAM@acm.demo", "password": "Passw0rd!"})
    assert dup.status_code == 409


def test_join_request_flow(login, sig_id):
    joiner = login("new.joiner@acm.demo")           # demo data already has a pending AI request
    lead = login("ai.lead@acm.demo")
    reqs = lead.get("/api/membership-requests").json()
    assert [r["email"] for r in reqs] == ["new.joiner@acm.demo"]
    assert login("cy.lead@acm.demo").get("/api/membership-requests").json() == []   # other SIG's lead sees none
    assert login("ai.member1@acm.demo").post(f"/api/membership-requests/{reqs[0]['id']}/approve").status_code == 403
    assert login("cy.lead@acm.demo").post(f"/api/membership-requests/{reqs[0]['id']}/approve").status_code == 403
    assert lead.post(f"/api/membership-requests/{reqs[0]['id']}/approve").status_code == 200
    members = lead.get(f"/api/sigs/{sig_id(lead, AI)}/members").json()
    assert "new.joiner@acm.demo" in {m["email"] for m in members}
    assert any("approved" in n["body"] for n in joiner.get("/api/notifications").json()["items"])
    # joining twice is refused
    assert joiner.post(f"/api/sigs/{sig_id(joiner, AI)}/join").status_code == 409


# ------------------------------------------------------------------ assigning work
def deliverable(sig, mode, **target):
    return {"sig_id": sig, "title": "Build a classifier", "description": "Use sklearn.",
            "priority": "HIGH", "due_at": iso(days=7), "checklist": ["Load data", "Train", "Report"],
            "target": {"mode": mode, **target}}


def test_lead_assigns_to_whole_sig_in_one_call(login, sig_id):
    lead = login("ai.lead@acm.demo")
    ai = sig_id(lead, AI)
    r = lead.post("/api/deliverables", json=deliverable(ai, "ALL"))
    assert r.status_code == 201 and r.json()["tasks_created"] == 5     # lead, co-lead, 3 members
    assert login("ai.member1@acm.demo").get("/api/tasks?mine=true").json()[0]["title"] in (
        "Build a classifier", "Linear regression from scratch")
    sem1 = lead.post("/api/deliverables", json=deliverable(ai, "SEMESTER", semester=1))
    assert sem1.json()["tasks_created"] == 1
    one = lead.post("/api/deliverables", json=deliverable(ai, "INDIVIDUAL", user_id=lead.get("/api/me").json()["id"]))
    assert one.json()["tasks_created"] == 1


def test_lead_cannot_assign_outside_own_sig(login, sig_id):
    lead = login("ai.lead@acm.demo")
    cy = sig_id(lead, CYBER)
    assert lead.post("/api/deliverables", json=deliverable(cy, "ALL")).status_code == 403
    member = login("ai.member1@acm.demo")
    assert member.post("/api/deliverables", json=deliverable(sig_id(member, AI), "ALL")).status_code == 403


def test_member_can_create_personal_task_but_not_assign_others(login, uid, sig_id):
    m = login("ai.member1@acm.demo")
    r = m.post("/api/tasks", json={"title": "Read the transformer paper", "sig_id": sig_id(m, AI)})
    assert r.status_code == 201 and r.json()["assignee_name"] == "AI Member 1"
    other = m.post("/api/tasks", json={"title": "x", "assignee_id": uid("ai.member2@acm.demo")})
    assert other.status_code == 403
    mine = r.json()["id"]
    assert m.patch(f"/api/tasks/{mine}", json={"title": "Read it twice", "status": "DONE"}).json()["status"] == "DONE"


# ------------------------------------------------------------------ the evidence trail
def test_checklist_drives_progress_and_member_cannot_self_complete(login):
    m = login("ai.member1@acm.demo")
    t = m.get("/api/tasks?mine=true").json()[0]
    assert t["progress"] == 50                                   # 2 of 4 items ticked in demo data
    item = next(c for c in t["checklist"] if not c["is_completed"])
    after = m.patch(f"/api/checklist/{item['id']}", json={"is_completed": True}).json()
    assert after["progress"] == 75
    assert m.patch(f"/api/tasks/{t['id']}", json={"status": "DONE"}).status_code == 400
    assert m.patch(f"/api/tasks/{t['id']}", json={"title": "My own title"}).status_code == 403
    assert m.delete(f"/api/tasks/{t['id']}").status_code == 403


def test_submit_review_approve(login):
    m = login("ai.member1@acm.demo")
    t = m.get("/api/tasks?mine=true").json()[0]
    assert m.post(f"/api/tasks/{t['id']}/submissions", json={}).status_code == 400
    assert m.post(f"/api/tasks/{t['id']}/submissions", json={"proof_url": "ftp://nope"}).status_code == 422
    sub = m.post(f"/api/tasks/{t['id']}/submissions",
                 json={"note": "Done, see repo.", "proof_url": "https://github.com/x/y"})
    assert sub.status_code == 201
    assert m.get(f"/api/tasks/{t['id']}").json()["status"] == "SUBMITTED"
    assert m.post(f"/api/submissions/{sub.json()['id']}/review",
                  json={"decision": "APPROVED"}).status_code == 403          # can't review own work
    assert login("cy.lead@acm.demo").post(f"/api/submissions/{sub.json()['id']}/review",
                                          json={"decision": "APPROVED"}).status_code == 403
    lead = login("ai.lead@acm.demo")
    queue = lead.get("/api/submissions").json()
    assert {q["assignee_name"] for q in queue} == {"AI Member 1", "AI Member 2"}
    done = lead.post(f"/api/submissions/{sub.json()['id']}/review", json={"decision": "APPROVED", "comment": "Nice"})
    assert done.json()["status"] == "DONE" and done.json()["progress"] == 100
    assert any("approved" in n["body"] for n in m.get("/api/notifications").json()["items"])
    assert lead.post(f"/api/submissions/{sub.json()['id']}/review", json={"decision": "APPROVED"}).status_code == 409


def test_review_changes_requested_reopens_task(login):
    lead = login("ai.lead@acm.demo")
    sub = lead.get("/api/submissions").json()[0]                  # member 2's demo submission
    r = lead.post(f"/api/submissions/{sub['id']}/review", json={"decision": "CHANGES_REQUESTED", "comment": "Add a plot"})
    assert r.json()["status"] == "IN_PROGRESS"
    m2 = login("ai.member2@acm.demo")
    assert any("Add a plot" in n["body"] for n in m2.get("/api/notifications").json()["items"])


# ------------------------------------------------------------------ officer powers
def test_remove_member_is_soft_and_keeps_history(login, uid, db):
    sec = login("secretary@acm.demo")
    victim = uid("ai.member3@acm.demo")
    assert sec.delete(f"/api/users/{victim}").status_code == 200
    u = sec.get(f"/api/users/{victim}").json()
    assert u["status"] == "REMOVED"
    assert any(t["assignee_name"] == "AI Member 3" for t in sec.get("/api/tasks").json())   # work is kept
    entry = sec.get("/api/audit").json()[0]
    assert entry["action"] == "member.removed" and entry["actor_name"] == "Sneha Menon"
    from fastapi.testclient import TestClient
    from app.main import app
    r = TestClient(app).post("/api/auth/login", json={"email": "ai.member3@acm.demo", "password": "Passw0rd!"})
    assert r.status_code == 403
    assert "ai.member3@acm.demo" not in {m["email"] for m in login("ai.lead@acm.demo").get("/api/users").json()}


def test_removing_a_lead_frees_the_seat(login, uid, sig_id):
    sec, chair = login("secretary@acm.demo"), login("chair@acm-tracker.org", "ChangeMe123!")
    ai = sig_id(sec, AI)
    assert sec.delete(f"/api/users/{uid('ai.lead@acm.demo')}").status_code == 200
    mem = next(m for m in sec.get(f"/api/sigs/{ai}/members").json() if m["email"] == "ai.member1@acm.demo")
    assert sec.patch(f"/api/memberships/{mem['membership_id']}", json={"role": "LEAD"}).status_code == 403   # not the Chairperson
    assert chair.patch(f"/api/memberships/{mem['membership_id']}", json={"role": "LEAD"}).status_code == 200


def test_cannot_remove_chair_or_self(login, uid):
    sec = login("secretary@acm.demo")
    assert sec.delete(f"/api/users/{uid('chair@acm-tracker.org')}").status_code == 400
    assert sec.delete(f"/api/users/{uid('secretary@acm.demo')}").status_code == 400


def test_office_and_seat_limits(login, uid, sig_id):
    sec = login("chair@acm-tracker.org", "ChangeMe123!")        # only the Chairperson grants positions
    assert sec.patch(f"/api/users/{uid('ai.member1@acm.demo')}", json={"global_role": "VICE_CHAIR"}).status_code == 409
    assert sec.patch(f"/api/users/{uid('ai.member1@acm.demo')}", json={"global_role": "SECRETARY"}).status_code == 409
    assert sec.patch(f"/api/users/{uid('ai.member1@acm.demo')}", json={"global_role": "CHAIRPERSON"}).status_code == 400
    ai = sig_id(sec, AI)
    mem = next(m for m in sec.get(f"/api/sigs/{ai}/members").json() if m["email"] == "ai.member1@acm.demo")
    assert sec.patch(f"/api/memberships/{mem['membership_id']}", json={"role": "LEAD"}).status_code == 409
    assert sec.patch(f"/api/memberships/{mem['membership_id']}", json={"role": "CO_LEAD"}).status_code == 409


def test_chair_transfer(login, uid):
    chair = login("chair@acm-tracker.org", "ChangeMe123!")
    assert login("secretary@acm.demo").post("/api/admin/chair-transfer",
                                            json={"successor_id": uid("vc1@acm.demo")}).status_code == 403
    assert chair.post("/api/admin/chair-transfer", json={"successor_id": uid("chair@acm-tracker.org")}).status_code == 400
    assert chair.post("/api/admin/chair-transfer", json={"successor_id": uid("vc1@acm.demo")}).status_code == 200
    assert chair.get("/api/me").json()["global_role"] == "MEMBER"
    assert login("vc1@acm.demo").get("/api/me").json()["global_role"] == "CHAIRPERSON"
    assert chair.get("/api/audit").status_code == 403            # old chair lost officer access


def test_roster_csv_and_stats(login):
    sec = login("secretary@acm.demo")
    csv_text = sec.get("/api/admin/roster.csv").text
    assert csv_text.splitlines()[0].startswith("name,email,roll_number")
    assert "ai.lead@acm.demo" in csv_text
    stats = sec.get("/api/stats").json()
    assert len(stats["sigs"]) == 4
    ai = next(s for s in stats["sigs"] if s["sig_name"] == AI)
    assert ai["pending_requests"] == 1 and ai["awaiting_review"] == 1 and ai["tasks_overdue"] == 1
    assert [s["sig_name"] for s in login("ai.lead@acm.demo").get("/api/stats").json()["sigs"]] == [AI]


# ------------------------------------------------------------------ learning paths
def test_learning_paths_and_progress(login, sig_id):
    m = login("ai.member1@acm.demo")
    paths = m.get(f"/api/sigs/{sig_id(m, AI)}/paths").json()
    assert [t["title"] for t in paths[0]["topics"]] == ["ML", "DL", "LSTM / GRU", "Transformers"]
    assert m.get(f"/api/sigs/{sig_id(m, CYBER)}/paths").status_code == 403
    topic = paths[0]["topics"][0]["id"]
    assert m.put(f"/api/me/topics/{topic}", json={"state": "DONE"}).json()["state"] == "DONE"
    lead = login("ai.lead@acm.demo")
    uid_ = m.get("/api/me").json()["id"]
    assert lead.get(f"/api/users/{uid_}/topic-progress").json()[0]["state"] == "DONE"
    assert login("ai.member2@acm.demo").get(f"/api/users/{uid_}/topic-progress").status_code == 404
    other = login("cy.member1@acm.demo")
    assert other.put(f"/api/me/topics/{topic}", json={"state": "DONE"}).status_code == 403
    assert lead.post(f"/api/sigs/{sig_id(lead, AI)}/paths", json={"name": "NLP"}).status_code == 201
    assert m.post(f"/api/sigs/{sig_id(m, AI)}/paths", json={"name": "Nope"}).status_code == 403


# ------------------------------------------------------------------ calendar & reminders
def test_calendar_scoping_and_event_permissions(login, sig_id):
    m = login("ai.member1@acm.demo")
    cal = m.get("/api/calendar").json()
    titles = {i["title"] for i in cal}
    assert "General body meeting" in titles and "AI SIG review day" in titles
    assert all(i["kind"] == "event" or i["mine"] for i in cal)           # no one else's deadlines
    cy = login("cy.member1@acm.demo").get("/api/calendar").json()
    assert "AI SIG review day" not in {i["title"] for i in cy}
    ev = {"title": "Workshop", "starts_at": iso(days=2)}
    assert m.post("/api/events", json={**ev, "sig_id": sig_id(m, AI)}).status_code == 403
    lead = login("ai.lead@acm.demo")
    assert lead.post("/api/events", json={**ev, "sig_id": sig_id(lead, AI)}).status_code == 201
    assert lead.post("/api/events", json=ev).status_code == 403              # club-wide is officer-only
    assert lead.post("/api/events", json={**ev, "sig_id": sig_id(lead, CYBER)}).status_code == 403
    assert login("secretary@acm.demo").post("/api/events", json=ev).status_code == 201
    bad = login("secretary@acm.demo").post("/api/events", json={**ev, "ends_at": iso(days=1)})
    assert bad.status_code == 400
    wk = next(i for i in m.get("/api/calendar").json() if i["title"] == "Workshop" and i["sig_id"])
    assert wk["can_edit"] is False


def test_reminders_fire_once(login, db):
    from app.services.reminders import run_reminders
    sent = run_reminders(db)
    assert sent > 0
    lead_notes = login("ai.lead@acm.demo").get("/api/notifications").json()["items"]
    assert any("overdue" in n["body"] for n in lead_notes)                   # leads hear about overdue work
    assert run_reminders(db) == 0                                            # idempotent
    m3 = login("ai.member3@acm.demo")
    assert any("overdue" in n["body"] for n in m3.get("/api/notifications").json()["items"])
    m3.post("/api/notifications/read", json={"all": True})
    assert m3.get("/api/notifications").json()["unread"] == 0


# ------------------------------------------------------------------ promote script
def test_promote_script(login, db):
    import pytest
    from app.promote import promote
    from app.core.security import hash_password
    from app.models import User
    db.add(User(full_name="Founder", email="founder@acm.demo", password_hash=hash_password("Passw0rd!")))
    db.commit()
    with pytest.raises(SystemExit):                                   # seat taken, no --force
        promote(db, "founder@acm.demo", "CHAIRPERSON", None, None, False)
    promote(db, "founder@acm.demo", "CHAIRPERSON", None, None, True)
    assert login("founder@acm.demo").get("/api/me").json()["global_role"] == "CHAIRPERSON"
    assert login("chair@acm-tracker.org", "ChangeMe123!").get("/api/me").json()["global_role"] == "MEMBER"
    promote(db, "founder@acm.demo", None, "Artificial Intelligence", "LEAD", True)
    me = login("founder@acm.demo").get("/api/me").json()
    assert len(me["led_sig_ids"]) == 1
    assert login("ai.lead@acm.demo").get("/api/me").json()["led_sig_ids"] == []
