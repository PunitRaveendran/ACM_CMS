"""Browser test of the real launch flow, from an EMPTY club (seed WITHOUT --demo):

temporary chair password -> sign up -> apply to ONE SIG -> chair approves the first request (no Lead yet)
-> member applies for SIG Lead -> chair approves -> a new member applies -> the Lead approves.

    python -m app.seed                 # in backend/, against a FRESH database (docker compose down -v first)
    pip install playwright && playwright install chromium
    python e2e/approval_flow.py

It creates users, so reset the database before running it again.
"""
import re
from playwright.sync_api import sync_playwright, expect
import os
B = os.environ.get("BASE_URL", "http://127.0.0.1:5173")
CHAIR_NEW = "A-Better-Pass-42"
errs = []

with sync_playwright() as p:
    br = p.chromium.launch()
    def ctx():
        c = br.new_context(viewport={"width": 1280, "height": 860}); pg = c.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "401" not in m.text and "403" not in m.text else None)
        return pg
    def sign_in(pg, email, pw):
        pg.goto(B + "/login"); pg.get_by_label("Email").fill(email); pg.get_by_label("Password").fill(pw)
        pg.get_by_role("button", name="Sign in").click()
    def sign_up(pg, name, email):
        pg.goto(B + "/login"); pg.get_by_text("New here? Create an account").click()
        pg.get_by_label("Full name").fill(name); pg.get_by_label("Email").fill(email); pg.get_by_label("Password").fill("Passw0rd!")
        pg.get_by_role("button", name="Create account").click()

    # 1. login page, logo and the animated switch
    pg = ctx(); pg.goto(B + "/login")
    expect(pg.get_by_alt_text("ACM Student Chapter")).to_be_visible()
    pg.screenshot(path="/tmp/n_login_light.png")
    sw = pg.get_by_role("switch"); assert sw.get_attribute("aria-checked") == "false"
    sw.click(); pg.wait_for_timeout(180); pg.screenshot(path="/tmp/n_toggle_mid.png")
    pg.wait_for_timeout(800); assert sw.get_attribute("aria-checked") == "true"
    pg.screenshot(path="/tmp/n_login_dark.png")
    pg.reload(); assert pg.get_by_role("switch").get_attribute("aria-checked") == "true"       # remembered

    # 2. Chairperson: temporary password must be replaced first
    sign_in(pg, "chair@acm-tracker.org", "ChangeMe123!")
    expect(pg.get_by_role("heading", name="Choose your own password")).to_be_visible()
    pg.screenshot(path="/tmp/n_force_pw.png")
    pg.get_by_label("Temporary password").fill("ChangeMe123!")
    pg.get_by_label("New password (at least 8 characters)").fill(CHAIR_NEW); pg.get_by_label("New password again").fill(CHAIR_NEW)
    pg.get_by_role("button", name="Save and continue").click()
    expect(pg.get_by_role("heading", name="Club admin")).to_be_visible()
    chair = pg

    # 3. A future SIG Lead signs up: unassigned, then applies to ONE SIG
    lead = ctx(); sign_up(lead, "Future Lead", "future.lead@acm.demo")
    expect(lead.get_by_text("You are not in a SIG yet")).to_be_visible()
    lead.get_by_role("link", name="Learning & SIGs").click()
    ai = lead.locator("div.rounded-xl", has_text="Artificial Intelligence").filter(has=lead.get_by_role("button", name="Request to join")).last
    ai.get_by_role("button", name="Request to join").click()
    expect(lead.get_by_text("Request pending")).to_be_visible()
    expect(lead.get_by_text("Already in Artificial Intelligence").first).to_be_visible()      # other SIGs locked
    assert lead.get_by_role("button", name="Request to join").count() == 0

    # 4. No Lead exists yet, so the Chairperson approves that first request
    chair.reload(); chair.get_by_role("button", name=re.compile("^Join requests")).click()
    expect(chair.get_by_text("Future Lead")).to_be_visible()
    chair.get_by_role("button", name="Approve").click()
    expect(chair.get_by_text("No pending join requests.")).to_be_visible()

    # 5. Member applies for SIG Lead; Chairperson decides
    lead.get_by_role("link", name="Apply for a position").click()
    lead.get_by_label("Position").select_option(label="SIG Lead · Artificial Intelligence")
    lead.get_by_label("Why you?").fill("I will run the study circles")
    lead.get_by_role("button", name="Send application").click()
    expect(lead.get_by_text("Waiting for the Chairperson")).to_be_visible()
    lead.screenshot(path="/tmp/n_positions.png")
    chair.reload(); chair.get_by_role("button", name=re.compile("^Position applications")).click()
    expect(chair.get_by_text("I will run the study circles")).to_be_visible()
    chair.screenshot(path="/tmp/n_applications.png")
    chair.get_by_role("button", name="Approve", exact=True).click()
    expect(chair.get_by_text("No applications waiting")).to_be_visible()

    # 6. Lead is now a Lead: a new member joins and the LEAD (not the chair) approves
    lead.reload(); expect(lead.get_by_role("link", name="My SIG")).to_be_visible()
    mem = ctx(); sign_up(mem, "First Member", "first.member@acm.demo")
    mem.get_by_role("link", name="Learning & SIGs").click()
    mem.locator("div.rounded-xl", has_text="Artificial Intelligence").filter(has=mem.get_by_role("button", name="Request to join")).last.get_by_role("button", name="Request to join").click()
    lead.get_by_role("link", name="My SIG").click()
    lead.get_by_role("button", name=re.compile("^Join requests")).click()
    expect(lead.get_by_text("First Member")).to_be_visible()
    lead.get_by_role("button", name="Approve").click()
    expect(lead.get_by_text("No pending requests.")).to_be_visible()
    mem.reload(); mem.get_by_role("link", name="Learning & SIGs").click()
    expect(mem.get_by_text("Member", exact=True).first).to_be_visible()
    lead.screenshot(path="/tmp/n_lead_after.png")
    chair.reload(); chair.screenshot(path="/tmp/n_chair_dark.png")
    br.close()
print("FULL APPROVAL FLOW PASSED; page errors:", errs or "none")
