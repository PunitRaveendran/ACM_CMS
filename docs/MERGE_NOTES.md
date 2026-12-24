# How TaskForge and the ACM tracker were merged

The two prototypes ran on different stacks (TaskForge: Electron + a JSON file on one computer;
acm-sig-tracker: Next.js + Supabase, pages talking straight to the database). The merge combines
their **domain model**, then re-implements it on FastAPI + React + PostgreSQL.

## What came from where

| Capability | From | Where it lives now |
|---|---|---|
| Users, SIGs, SIG memberships with PENDING / APPROVED, semester, roll number | acm-sig-tracker | `users`, `sigs`, `sig_memberships` · `routers/auth.py`, `sigs.py` |
| Join-request flow (request, Lead approves) | acm-sig-tracker | `routers/sigs.py` · `LeadDashboard`, `Learning` pages |
| Member / Lead / Chair dashboards, roster, CSV export, chair succession | acm-sig-tracker | `MyWork`, `LeadDashboard`, `ClubDashboard` · `routers/admin.py` |
| Assign work to one person, a semester or a whole SIG | acm-sig-tracker | `POST /deliverables` (now one transaction, with a real `deliverables` table) |
| Permission engine (`managedUserIds`, `canView`, `canManage`, `canWork`) | TaskForge | `app/policies.py`, generalised to officers + SIG leads |
| Task lifecycle: status, progress (manual or checklist-driven), priority, tags, comments | TaskForge | `models.Task`, `services/tasks.py`, `routers/tasks.py` |
| Calendar of deadlines | TaskForge | `GET /calendar` · `CalendarPage` (now also shows events) |
| Deadline and overdue reminders, in-app notifications | TaskForge | `services/reminders.py` (APScheduler, every 15 min), `routers/notifications.py` |
| Activity feed | TaskForge | `audit_log` + `GET /audit` |

## New in the merge (the gaps listed in the design)

| Gap | Implementation |
|---|---|
| Secretary, Vice-Chair, Treasurer, Webmaster roles | `users.global_role`; single-seat offices enforced by a partial unique index |
| Co-Lead | `sig_memberships.role = CO_LEAD`, same powers as Lead for their SIG; one Lead + one Co-Lead per SIG enforced by the database |
| Learning paths | `learning_paths`, `topics`, `topic_progress`; Leads edit, members track, Leads see progress |
| Proof of work and review | `submissions`; member submits link + note, Lead approves or requests changes; nobody reviews their own work |
| Club and SIG events on the calendar | `calendar_events`; officers add club-wide, Leads add for their SIG |
| Member status and soft delete | `users.status`; removal keeps tasks and history and frees any Lead seat |
| Audit log | `audit_log` for removals, role changes, approvals, chair hand-over, exports |
| Webmaster | account creation and password resets only, with no access to tasks or progress |

## Decisions taken from the club's approval design

| Question left open in the design | Decision |
|---|---|
| One SIG per member, or several? | **One at a time**, enforced by a unique index on active memberships |
| Who approves a join request? | That SIG's Lead or Co-Lead. A SIG with no Lead yet is approved by the Chairperson |
| Who grants Lead, Co-Lead, Vice-Chair, Secretary, Treasurer, Webmaster? | **Only the Chairperson**, from a member's application or directly from the roster |
| How does the first Chairperson get in? | Seeded with a **temporary password** that must be changed at first sign-in. The same applies to accounts created or reset by someone else |
| Dummy data? | None by default. `--demo` is opt-in |

## Problems in the old code that were deliberately not carried over

* `auth-redirect.ts` sent two hardcoded test emails to the chair and lead dashboards. Removed.
* Role checks lived in the browser and depended on database policies that were not in the repo. Every rule is now enforced in the API (`policies.py`) and covered by tests.
* `deleteUserAccount` had no caller check, deleted every incomplete subtask in the database, and hard-deleted tasks other people were assigned. Replaced by an officer-only soft delete.
* `transferChairAuthority` trusted a chair id sent by the browser. The caller now comes from the login token, and the swap runs in one transaction.
* "Grouped deliverables" were guessed in the browser by matching titles and dates. There is now a `deliverables` table.
* TaskForge kept the logged-in user inside its data file and let people claim roles with shared secret codes. Replaced by cookie login and officer-granted roles.

## Deliberate deviations from the design document

* **No Alembic yet.** `db/schema.sql` is the baseline and the API applies it to an empty database. Add Alembic when the schema first needs to change after real data exists.
* **No PostgreSQL extensions.** The schema no longer needs `pgcrypto` or `citext` (UUIDs are built in; e-mail is stored lower-cased and checked), so it runs on managed databases where you can't create extensions.
* **Default seed chair e-mail** is `chair@acm-tracker.org` (placeholder). The `.local` domain is rejected by the e-mail validator, so set `SEED_CHAIR_EMAIL` to a real address.

## Not in v0 (as planned in the design)

GitHub sync, time tracking, AI follow-ups, Kanban board, Alembic migrations, e-mail/WhatsApp reminders (reminders are in-app only), a port of the original Playwright tests (a new browser smoke test is in `e2e/`).
