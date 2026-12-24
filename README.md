# ACM Student Tracker

A full-stack club operating workspace and tracker for an ACM Student Chapter. Members track SIG learning paths, collaborate on deliverables via a drag-and-drop Kanban board, log daily stand-ups, manage personal TODOs, and share public achievement portfolios, while SIG Leads and Officers review proof of work and export monthly reports.

Built with **FastAPI**, **React 18**, **TypeScript**, **Tailwind CSS v4**, and **PostgreSQL**.

---

## Features

- **Drag-and-Drop Kanban Board (`My work`):** Checklist-driven deliverables, overdue tracking, priority indicators, and real-time progress updates.
- **Daily Progress & Stand-up (`/standup`):** Quick 60-second check-in tracking work summary, blockers, hours spent, and active-day streaks.
- **Zero-Cost 8:30 PM Reminders:** One-click WhatsApp group broadcast message generator for SIG Leads (`/api/standups/whatsapp-broadcast`) plus opt-in browser notification prompts.
- **Club Operating Calendar (`/calendar`):** Combines task deadlines, SIG sessions, and club events with officer-configurable Club Off / Holiday / Exam days that protect member streaks.
- **Personalized TODO Pad (`/todos`):** Self-contained personal checklist with tags, priorities, due dates, and one-click promotion into an official task.
- **SIG Learning Paths & Resource Vault (`/learning`):** Structured topic roadmaps per SIG with attached documentation, videos, repos, and guides.
- **Proof of Work & GitHub Previews:** Validated `http://` / `https://` proof links with automatic metadata previews for GitHub repos, PRs, issues, and commits.
- **Hall of Fame Leaderboard (`/leaderboard`):** XP scoring, top-3 podium, SIG filters, and achievement badges.
- **Public Member Showcase (`/portfolio/:id` & `/u/:id`):** Unauthenticated, shareable portfolio displaying bio, skills, SIG roles, XP, badges, and verified work proofs (configurable public/private toggle).
- **Executive Monthly Reports (`/reports`):** SIG-scoped and chapter-wide activity breakdowns formatted with print-to-PDF CSS.
- **Real-Time Notifications & Broadcasts:** Server-Sent Events (SSE) stream (`/api/notifications/stream`) for deadlines, assignments, reviews, and pinned chapter announcements.
- **Security Hardening:** Argon2 password hashes, 30-minute access tokens + 7-day rotating `refresh_token` httpOnly cookies, CSRF double-submit validation, and sliding-window login rate limiting (`429` after 5 failures in 5 min).

---

## Roles

| Role | Access |
|---|---|
| **Member** | Own tasks, stand-ups, personal TODOs, proof submissions, public portfolio settings, learning paths, leaderboard, calendar, and notifications. Can apply to one SIG and apply for club/SIG positions. |
| **SIG Lead / Co-Lead** | Member access plus SIG dashboard, member roster, join requests, work assignment, proof review, learning resource management, and WhatsApp reminder broadcasts for their SIG. |
| **Chairperson** | Full chapter access. Appoints all positions, decides position applications, manages club schedule days, and can transfer the Chair seat. |
| **Vice-Chairperson / Secretary** | Club-wide member directory, join requests across SIGs, club events, schedule off-days, chapter announcements, audit log, and member removal. |
| **Treasurer** | Member-level workspace access. |
| **Webmaster** | Account administration only (create accounts, reset passwords). No access to SIG tasks or member progress. |

### Joining & Leadership Flow

1. A new member signs up (always created as a plain `MEMBER`) and applies to **one** of the four SIGs (`Artificial Intelligence`, `Cyber Security`, `Web and App Development`, `Game Dev (Glitch)`).
2. The SIG's Lead (or Chairperson if vacant) approves or rejects the membership request.
3. Approved SIG members can apply for open positions (`SIG_LEAD`, `SIG_CO_LEAD`, `VICE_CHAIR`, `SECRETARY`, `TREASURER`, `WEBMASTER`).
4. Only the Chairperson approves positions or updates appointments directly from the club roster.

---

## Project Structure

```
backend/
  app/
    core/             settings (config.py), database setup (db.py), JWT/Argon2 (security.py), rate limiter (rate_limit.py)
    routers/          auth, users, sigs, positions, learning, tasks, calendar, notifications,
                      admin, announcements, leaderboard, github, standups, schedule, reports, portfolio, todos
    services/         audit/notify helpers, SSE event bus, task rules, deadline reminder scheduler
    seed.py           creates SIGs, learning paths, Chairperson, and optional demo data
    promote.py        CLI helper to grant positions
  tests/              pytest suite (50 tests against PostgreSQL)
  Dockerfile          backend container image
frontend/
  src/
    api/              fetch client with CSRF header & 401 refresh retry, TypeScript models
    components/       UI primitives, modals, Kanban TaskCard, GitHubPreview, AnnouncementBanner
    pages/            MyWork, StandupPage, TodoPage, Learning, Leaderboard, CalendarPage,
                      MonthlyReportsPage, PublicPortfolioPage, LeadDashboard, ClubDashboard, Accounts, Positions
  nginx.conf          SPA routing & unbuffered SSE /api proxy
  Dockerfile          multi-stage Node + Nginx production image
db/
  schema.sql          PostgreSQL schema (auto-applied on empty DB, with incremental table checks in db.py)
docker-compose.yml    local Postgres (`up -d`) and full stack (`--profile prod up -d --build`)
```

---

## Getting Started (Local Development)

### Requirements

- Python 3.12+ (or 3.11+)
- Node.js 18+
- PostgreSQL 13+ (or Docker)

### 1. Start PostgreSQL

```bash
docker compose up -d
```

Starts PostgreSQL 16 on `localhost:5432` with user `acm`, password `acm`, database `acm_tracker`, and test database `acm_test`.

### 2. Configure & Run the Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Seed the database (choose one mode):

```bash
# Minimal chapter setup (4 SIGs, learning paths, Chairperson from .env):
python -m app.seed

# Development setup WITH demo officers, leads, members, tasks, and events:
python -m app.seed --demo
```

Start FastAPI on port `8000`:

```bash
PYTHONPATH="" venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

API interactive docs are available at `http://127.0.0.1:8000/docs` (health check: `GET /api/health`).

### 3. Run the Frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` requests to `http://127.0.0.1:8000`.

---

## Seeded Logins & Passwords

### Default Chairperson (`.env` / `app.seed`)

Configured via `SEED_CHAIR_EMAIL`, `SEED_CHAIR_PASSWORD`, and `SEED_CHAIR_NAME` in `backend/.env`:

| Role | Email | Default Password | Notes |
|---|---|---|---|
| **Chairperson** | `chair@acm-tracker.org` | `ChangeMe123!` | Prompts to choose a new password on first login |

### Demo Accounts (`app.seed --demo`)

All `@acm.demo` accounts use the password **`Passw0rd!`** (do **not** run `--demo` against a production database):

| Role | Email | Password |
|---|---|---|
| **Secretary** | `secretary@acm.demo` | `Passw0rd!` |
| **Vice-Chairperson (1 & 2)** | `vc1@acm.demo`, `vc2@acm.demo` | `Passw0rd!` |
| **Treasurer** | `treasurer@acm.demo` | `Passw0rd!` |
| **Webmaster** | `webmaster@acm.demo` | `Passw0rd!` |
| **SIG Leads** | `ai.lead@acm.demo`, `cy.lead@acm.demo`, `wa.lead@acm.demo`, `gd.lead@acm.demo` | `Passw0rd!` |
| **SIG Co-Leads** | `ai.colead@acm.demo`, `cy.colead@acm.demo`, `wa.colead@acm.demo`, `gd.colead@acm.demo` | `Passw0rd!` |
| **Members** | `ai.member1@acm.demo` … `ai.member3@acm.demo` (same for `cy`, `wa`, `gd`) | `Passw0rd!` |
| **Pending Joiner** | `new.joiner@acm.demo` | `Passw0rd!` |

---

## Configuration (`backend/.env`)

| Variable | Purpose | Default |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql+psycopg://acm:acm@localhost:5432/acm_tracker` |
| `SECRET_KEY` | Signing secret for access/refresh JWTs (change to 32+ random chars in prod) | `dev-secret-change-me` |
| `ACCESS_TOKEN_MINUTES` | Short-lived access token lifetime (minutes) | `30` |
| `REFRESH_TOKEN_DAYS` | Sliding refresh token lifetime (days) | `7` |
| `COOKIE_SECURE` | Set `Secure` flag on auth/CSRF cookies (enable behind HTTPS) | `false` |
| `CORS_ORIGINS` | Allowed CORS origins | `["http://localhost:5173"]` |
| `APP_BASE_URL` | Fallback public base URL used in WhatsApp broadcast links | `http://localhost:5173` |
| `CLUB_TIMEZONE` | IANA timezone used for stand-up dates and streak calculation | `Asia/Kolkata` |
| `SCHEDULER_ENABLED` | Enable APScheduler deadline/overdue reminder background job | `true` |
| `REMINDER_LEAD_HOURS` | Hours ahead of deadline to send upcoming reminder | `24` |
| `RATE_LIMITING_ENABLED` | Enable login rate limiter (5 failures / 5 min -> HTTP 429) | `true` |
| `CSRF_ENABLED` | Enforce double-submit `csrf_token` / `X-CSRF-Token` validation | `true` |
| `SEED_CHAIR_EMAIL` / `SEED_CHAIR_PASSWORD` / `SEED_CHAIR_NAME` | Initial Chairperson credentials for `app.seed` | `chair@acm-tracker.org` / `ChangeMe123!` / `Chairperson` |

---

## Tests & Production Build

### Backend Tests (pytest + PostgreSQL)

Ensure the test database exists (reset on every test session — never point `TEST_DATABASE_URL` at production):

```bash
cd backend
PYTHONPATH="" TEST_DATABASE_URL="postgresql+psycopg://acm:acm@localhost:5432/acm_test" venv/bin/pytest -v
```

### Frontend Typecheck & Production Build

```bash
cd frontend
npm run build
```

---

## Production Deployment (Docker Compose)

Update `backend/.env` with a strong `SECRET_KEY`, set `COOKIE_SECURE=true` if serving behind HTTPS TLS termination, and update `APP_BASE_URL` / `CORS_ORIGINS`. Then launch the full stack (PostgreSQL + FastAPI + Nginx SPA):

```bash
docker compose --profile prod up -d --build
docker compose --profile prod exec backend python -m app.seed
```

The web app will be served on port `8080` (`http://localhost:8080`) with `/api/*` and SSE notifications proxied to the backend.
