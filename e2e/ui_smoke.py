"""Browser smoke test (Playwright). Needs the API and the Vite dev server running and demo data seeded:

    python -m app.seed --demo          # in backend/, against a FRESH database
    pip install playwright && playwright install chromium
    python e2e/ui_smoke.py

It changes data (submits work, approves a request), so reseed a fresh database before re-running.
"""
import re, sys
from playwright.sync_api import sync_playwright, expect

import os
BASE = os.environ.get("BASE_URL", "http://127.0.0.1:5173")
errors = []

def login(page, email, pw="Passw0rd!"):
    page.goto(BASE + "/login")
    page.get_by_label("Email").fill(email)
    page.get_by_label("Password").fill(pw)
    page.get_by_role("button", name="Sign in").click()

with sync_playwright() as p:
    b = p.chromium.launch()
    def new(email, pw="Passw0rd!"):
        ctx = b.new_context(viewport={"width": 1280, "height": 900})
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
        login(page, email, pw)
        return page

    # ---- member
    pg = new("ai.member1@acm.demo")
    expect(pg.get_by_role("heading", name="My work")).to_be_visible()
    pg.get_by_text("Linear regression from scratch").first.click()
    modal = pg.locator("div.fixed")
    expect(modal.get_by_text("Proof of work")).to_be_visible()
    expect(modal.get_by_text("Progress · 50%")).to_be_visible()
    box = modal.get_by_role("checkbox").nth(2)
    box.click()
    expect(modal.get_by_text("Progress · 75%")).to_be_visible()
    modal.get_by_placeholder("Link to your work").fill("https://github.com/demo/lr")
    modal.get_by_placeholder("What did you do?").fill("Finished all steps")
    modal.get_by_role("button", name="Submit", exact=True).click()
    expect(modal.get_by_text("Pending").first).to_be_visible()
    pg.screenshot(path="/tmp/member_task.png")
    pg.keyboard.press("Escape"); pg.locator("div.fixed button[aria-label=Close]").click()
    expect(pg.get_by_text("Awaiting review").first).to_be_visible()
    # member must not see lead/club navigation
    assert pg.get_by_role("link", name="Club admin").count() == 0 and pg.get_by_role("link", name="My SIG").count() == 0
    pg.get_by_role("link", name="Calendar").click()
    expect(pg.get_by_text("General body meeting")).to_be_visible()
    pg.screenshot(path="/tmp/member_calendar.png")
    pg.get_by_role("link", name="Learning & SIGs").click()
    expect(pg.get_by_text("Core AI path")).to_be_visible()
    pg.screenshot(path="/tmp/member_learning.png")

    # ---- lead
    pg = new("ai.lead@acm.demo")
    expect(pg.get_by_role("heading", name="Artificial Intelligence")).to_be_visible()
    expect(pg.get_by_text("AI Member 3")).to_be_visible()
    pg.screenshot(path="/tmp/lead_members.png")
    pg.get_by_role("button", name=re.compile("Join requests")).click()
    pg.get_by_role("button", name="Approve").click()
    expect(pg.get_by_text("No pending requests.")).to_be_visible()
    pg.get_by_role("button", name=re.compile(r"^Review")).click()
    expect(pg.get_by_role("button", name="Open to review").first).to_be_visible()
    pg.get_by_role("button", name="Open to review").first.click()
    pg.get_by_role("button", name="Approve").click()
    pg.wait_for_timeout(500)
    pg.screenshot(path="/tmp/lead_review.png")

    # ---- officer
    pg = new("secretary@acm.demo")
    expect(pg.get_by_role("heading", name="Club admin")).to_be_visible()
    pg.get_by_role("button", name="Roster").click()
    expect(pg.get_by_text("AI Member 1").first).to_be_visible()
    pg.get_by_role("button", name="Manage").first.click()
    pg.screenshot(path="/tmp/officer_manage.png")
    pg.locator("div.fixed button[aria-label=Close]").click()
    pg.get_by_role("button", name="Audit log").click()
    expect(pg.get_by_text("membership.approved")).to_be_visible()
    pg.screenshot(path="/tmp/officer_audit.png")

    # ---- webmaster: accounts only, no work data
    pg = new("webmaster@acm.demo")
    expect(pg.get_by_role("heading", name="Accounts")).to_be_visible()
    assert pg.get_by_role("link", name="Club admin").count() == 0

    # ---- bad login shows an error and stays on /login
    pg = b.new_context().new_page()
    login(pg, "ai.member1@acm.demo", "wrong-password")
    expect(pg.get_by_text("Wrong email or password")).to_be_visible()
    b.close()

real = [e for e in errors if "401" not in e]   # the expected 401 on the first /me call and the bad login
print("UI smoke test passed")
print("console errors (excluding expected 401s):", real or "none")
