"""The approval flow: sign up -> apply to one SIG -> Lead approves -> member applies for a title ->
the Chairperson decides. Plus temporary passwords and the zero-data start."""
from fastapi.testclient import TestClient
from sqlalchemy import select, text

AI, CYBER, WEBAPP = "Artificial Intelligence", "Cyber Security", "Web and App Development"
CHAIR = ("chair@acm-tracker.org", "ChangeMe123!")


def signup(email, name="Some Person"):
    from app.main import app
    c = TestClient(app)
    r = c.post("/api/auth/signup", json={"full_name": name, "email": email, "password": "Passw0rd!"})
    assert r.status_code == 201, r.text
    return c


# ------------------------------------------------------------------ one SIG per member
def test_a_member_joins_one_sig_at_a_time(login, sig_id):
    m = login("ai.member1@acm.demo")
    r = m.post(f"/api/sigs/{sig_id(m, CYBER)}/join")
    assert r.status_code == 409 and "one SIG at a time" in r.json()["detail"]
    pending = login("new.joiner@acm.demo")                         # already has a pending AI request
    assert pending.post(f"/api/sigs/{sig_id(pending, WEBAPP)}/join").status_code == 409
    lead = login("ai.lead@acm.demo")
    req = lead.get("/api/membership-requests").json()[0]
    lead.post(f"/api/membership-requests/{req['id']}/reject")
    assert pending.post(f"/api/sigs/{sig_id(pending, WEBAPP)}/join").status_code == 201      # free to apply elsewhere


def test_officer_cannot_double_book_someone_into_two_sigs(login, uid, sig_id):
    chair = login(*CHAIR)
    r = chair.post("/api/memberships", json={"user_id": uid("ai.member1@acm.demo"), "sig_id": sig_id(chair, CYBER)})
    assert r.status_code == 409


# ------------------------------------------------------------------ titles
def test_member_applies_for_sig_lead_and_chair_decides(login, uid, sig_id):
    m = login("ai.member1@acm.demo")
    ai, cy = sig_id(m, AI), sig_id(m, CYBER)
    assert m.post("/api/position-requests", json={"position": "SIG_LEAD", "sig_id": cy}).status_code == 403   # not in that SIG
    assert m.post("/api/position-requests", json={"position": "SIG_LEAD"}).status_code == 400
    r = m.post("/api/position-requests", json={"position": "SIG_LEAD", "sig_id": ai, "reason": "I run the study group"})
    assert r.status_code == 201
    assert m.post("/api/position-requests", json={"position": "SIG_LEAD", "sig_id": ai}).status_code == 409   # duplicate
    # only the Chairperson sees and decides
    sec = login("secretary@acm.demo")
    assert sec.get("/api/position-requests").status_code == 403
    assert sec.post(f"/api/position-requests/{r.json()['id']}/approve", json={}).status_code == 403
    assert m.get("/api/position-requests").status_code == 403
    chair = login(*CHAIR)
    pending = chair.get("/api/position-requests").json()
    assert len(pending) == 1 and pending[0]["current_holders"] == ["AI Lead"] and pending[0]["seat_full"] is True
    assert chair.post(f"/api/position-requests/{r.json()['id']}/approve", json={}).status_code == 409   # seat held
    assert chair.post(f"/api/position-requests/{r.json()['id']}/approve", json={"replace": True}).status_code == 200
    assert len(m.get("/api/me").json()["led_sig_ids"]) == 1
    assert login("ai.lead@acm.demo").get("/api/me").json()["led_sig_ids"] == []
    assert any("SIG Lead" in n["body"] for n in m.get("/api/notifications").json()["items"])
    assert m.get("/api/me/position-requests").json()[0]["status"] == "APPROVED"


def test_vice_chair_application_and_seat_limit(login):
    person = signup("unassigned@acm.demo", "Unassigned Person")           # no SIG needed for club titles
    r = person.post("/api/position-requests", json={"position": "VICE_CHAIR", "reason": "Happy to help"})
    assert r.status_code == 201
    chair = login(*CHAIR)
    assert chair.post(f"/api/position-requests/{r.json()['id']}/approve", json={"replace": True}).status_code == 409  # two VCs already
    vc = next(u for u in chair.get("/api/users").json() if u["global_role"] == "VICE_CHAIR")
    assert chair.patch(f"/api/users/{vc['id']}", json={"global_role": "MEMBER"}).status_code == 200
    assert chair.post(f"/api/position-requests/{r.json()['id']}/approve", json={}).status_code == 200
    assert person.get("/api/me").json()["global_role"] == "VICE_CHAIR" and person.get("/api/me").json()["is_officer"]


def test_decline_and_withdraw(login, sig_id):
    m = login("ai.member2@acm.demo")
    a = m.post("/api/position-requests", json={"position": "TREASURER"}).json()
    b = m.post("/api/position-requests", json={"position": "WEBMASTER"}).json()
    chair = login(*CHAIR)
    assert chair.post(f"/api/position-requests/{a['id']}/reject", json={"note": "Seat is taken"}).status_code == 200
    assert any("declined" in n["body"] and "Seat is taken" in n["body"] for n in m.get("/api/notifications").json()["items"])
    assert m.delete(f"/api/position-requests/{b['id']}").status_code == 200
    assert chair.get("/api/position-requests").json() == []
    assert login("ai.member3@acm.demo").delete(f"/api/position-requests/{a['id']}").status_code == 404   # not theirs


def test_only_the_chairperson_grants_positions(login, uid, sig_id):
    sec, chair = login("secretary@acm.demo"), login(*CHAIR)
    target = uid("ai.member1@acm.demo")
    assert sec.patch(f"/api/users/{target}", json={"global_role": "WEBMASTER"}).status_code == 403
    assert sec.post("/api/memberships", json={"user_id": target, "sig_id": sig_id(sec, AI), "role": "CO_LEAD"}).status_code == 403
    assert chair.patch(f"/api/users/{target}", json={"global_role": "WEBMASTER"}).status_code == 200
    # but other officers keep their own powers: status changes and removals
    assert sec.patch(f"/api/users/{uid('ai.member2@acm.demo')}", json={"status": "INACTIVE"}).status_code == 200


def test_open_positions_lists_current_holders(login):
    data = login("ai.member1@acm.demo").get("/api/positions/open").json()
    vc = next(p for p in data["club"] if p["position"] == "VICE_CHAIR")
    assert vc["capacity"] == 2 and len(vc["holders"]) == 2
    ai = next(s for s in data["sigs"] if s["sig_name"] == AI)
    assert ai["lead"] == "AI Lead" and ai["is_my_sig"] is True


# ------------------------------------------------------------------ temporary passwords
def test_temporary_password_must_be_changed(login):
    web = login("webmaster@acm.demo")
    r = web.post("/api/admin/users", json={"full_name": "New Treasurer", "email": "nt@acm.demo", "password": "Temp-Pass-1"})
    assert r.status_code == 201
    from app.main import app
    c = TestClient(app)
    assert c.post("/api/auth/login", json={"email": "nt@acm.demo", "password": "Temp-Pass-1"}).status_code == 200
    assert c.get("/api/me").json()["must_change_password"] is True
    blocked = c.get("/api/tasks")
    assert blocked.status_code == 403 and blocked.json()["detail"] == "PASSWORD_CHANGE_REQUIRED"
    assert c.post("/api/me/password", json={"current": "Temp-Pass-1", "new": "Temp-Pass-1"}).status_code == 400
    assert c.post("/api/me/password", json={"current": "wrong", "new": "My-Own-Pass-9"}).status_code == 400
    assert c.post("/api/me/password", json={"current": "Temp-Pass-1", "new": "My-Own-Pass-9"}).status_code == 200
    assert c.get("/api/tasks").status_code == 200 and c.get("/api/me").json()["must_change_password"] is False


# ------------------------------------------------------------------ the real start: zero members
def test_clean_start_bootstraps_the_whole_club(db):
    from app.core.db import SessionLocal, engine
    from app.models import User, Sig
    from app.seed import seed_core
    with engine.begin() as c:
        c.execute(text("truncate users, sigs restart identity cascade"))
    with SessionLocal() as s:
        seed_core(s)                                              # no --demo
    users = db.scalars(select(User)).all()
    assert [u.email for u in users] == ["chair@acm-tracker.org"] and users[0].must_change_password is True
    assert len(db.scalars(select(Sig)).all()) == 4

    from app.main import app
    chair = TestClient(app)
    assert chair.post("/api/auth/login", json={"email": CHAIR[0], "password": CHAIR[1]}).status_code == 200
    assert chair.get("/api/users").status_code == 403                                     # locked until the password changes
    assert chair.post("/api/me/password", json={"current": CHAIR[1], "new": "A-Better-Pass-42"}).status_code == 200
    sigs = {s["name"]: s["id"] for s in chair.get("/api/sigs").json()}

    # Day 1: a future SIG Lead signs up and applies for the AI SIG. Nobody leads it yet, so the Chairperson approves.
    lead = signup("future.lead@acm.demo", "Future Lead")
    assert lead.get("/api/me").json()["memberships"] == []                                # unassigned
    assert lead.post(f"/api/sigs/{sigs[AI]}/join").status_code == 201
    req = chair.get("/api/membership-requests").json()
    assert [r["email"] for r in req] == ["future.lead@acm.demo"]
    assert chair.post(f"/api/membership-requests/{req[0]['id']}/approve").status_code == 200
    # They apply for Lead; the Chairperson approves.
    app_ = lead.post("/api/position-requests", json={"position": "SIG_LEAD", "sig_id": sigs[AI]}).json()
    assert chair.post(f"/api/position-requests/{app_['id']}/approve", json={}).status_code == 200
    assert len(lead.get("/api/me").json()["led_sig_ids"]) == 1

    # Day 2: a new member joins; now the SIG Lead (not the Chairperson) sees and approves the request.
    member = signup("first.member@acm.demo", "First Member")
    member.post(f"/api/sigs/{sigs[AI]}/join")
    reqs = lead.get("/api/membership-requests").json()
    assert [r["email"] for r in reqs] == ["first.member@acm.demo"]
    assert lead.post(f"/api/membership-requests/{reqs[0]['id']}/approve").status_code == 200
    assert member.get("/api/me").json()["memberships"][0]["status"] == "APPROVED"
    assert member.get("/api/users").json()[0]["email"] == "first.member@acm.demo"          # still sees only themselves
