-- ACM Student Tracker: v0 unified schema (PostgreSQL 13+)
-- Merges the acm-sig-tracker (Supabase) data shape with TaskForge's task lifecycle.
-- Origin tags: [ACM] from acm-sig-tracker, [TF] from TaskForge, [NEW] new in the merge.

-- No extensions required: gen_random_uuid() is built in from PostgreSQL 13, and e-mail addresses
-- are stored lower-cased (enforced below), so the schema also runs on managed PostgreSQL
-- services where you cannot CREATE EXTENSION.

-- ---------------------------------------------------------------- enums
CREATE TYPE global_role AS ENUM
  ('CHAIRPERSON', 'VICE_CHAIR', 'SECRETARY', 'TREASURER', 'WEBMASTER', 'MEMBER');   -- [ACM CHAIR/MEMBER] + [NEW]
CREATE TYPE account_status AS ENUM ('ACTIVE', 'INACTIVE', 'ALUMNI', 'REMOVED');     -- [NEW] soft delete
CREATE TYPE sig_role AS ENUM ('LEAD', 'CO_LEAD', 'MEMBER');                         -- [ACM] (TF "head" = LEAD)
CREATE TYPE membership_status AS ENUM ('PENDING', 'APPROVED', 'REJECTED');          -- [ACM]
CREATE TYPE task_priority AS ENUM ('LOW', 'MEDIUM', 'HIGH');                        -- [ACM]
CREATE TYPE task_status AS ENUM ('TODO', 'IN_PROGRESS', 'SUBMITTED', 'DONE');       -- [TF todo/doing/done] + SUBMITTED [NEW]
CREATE TYPE progress_mode AS ENUM ('MANUAL', 'CHECKLIST');                          -- [TF] (GITHUB mode added in v0.5)
CREATE TYPE review_status AS ENUM ('PENDING', 'APPROVED', 'CHANGES_REQUESTED');     -- [NEW]
CREATE TYPE event_type AS ENUM ('SESSION', 'REVIEW', 'EVENT', 'OTHER');             -- [NEW]
CREATE TYPE topic_state AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'DONE');             -- [NEW]
CREATE TYPE position_kind AS ENUM                                                   -- [NEW] positions a member can apply for
  ('SIG_LEAD', 'SIG_CO_LEAD', 'VICE_CHAIR', 'SECRETARY', 'TREASURER', 'WEBMASTER');

-- ---------------------------------------------------------------- people
CREATE TABLE users (                                                                -- [ACM profiles] + [TF users]
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name     text NOT NULL,
  email         text NOT NULL UNIQUE CHECK (email = lower(email)),
  roll_number   text UNIQUE,                                                        -- [ACM]
  password_hash text NOT NULL,                                                      -- argon2/bcrypt (replaces Supabase Auth / TF scrypt)
  must_change_password boolean NOT NULL DEFAULT false,                              -- true for temporary passwords (first Chairperson, admin-created accounts)
  global_role   global_role NOT NULL DEFAULT 'MEMBER',
  status        account_status NOT NULL DEFAULT 'ACTIVE',
  semester      smallint CHECK (semester BETWEEN 1 AND 8),                          -- [ACM] used for semester-wide assignment
  avatar_url    text,
  github_login  text,                                                               -- [TF] public username only in v0
  bio           text,
  linkedin_url  text,
  skills        text[] DEFAULT '{}',
  is_portfolio_public boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz,
  removed_at    timestamptz,
  removed_by    uuid REFERENCES users(id)
);

-- Exactly one active holder for each single-seat office.
CREATE UNIQUE INDEX one_holder_per_office ON users (global_role)
  WHERE global_role IN ('CHAIRPERSON', 'SECRETARY', 'TREASURER') AND status <> 'REMOVED';

CREATE TABLE sigs (                                                                 -- [ACM sigs] = [TF teams]
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL UNIQUE,
  domain      text NOT NULL,
  description text NOT NULL DEFAULT '',
  color       text,                                                                 -- [TF team colour]
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sig_memberships (                                                      -- [ACM]
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sig_id       uuid NOT NULL REFERENCES sigs(id) ON DELETE CASCADE,
  role         sig_role NOT NULL DEFAULT 'MEMBER',
  status       membership_status NOT NULL DEFAULT 'PENDING',
  requested_at timestamptz NOT NULL DEFAULT now(),
  decided_by   uuid REFERENCES users(id),
  decided_at   timestamptz,
  UNIQUE (user_id, sig_id)
);
CREATE INDEX sig_memberships_user_idx ON sig_memberships (user_id);

-- A person belongs to (or has requested) exactly one SIG at a time.
CREATE UNIQUE INDEX one_active_sig_per_user ON sig_memberships (user_id)
  WHERE status IN ('PENDING', 'APPROVED');

-- One Lead and one Co-Lead per SIG.
CREATE UNIQUE INDEX one_lead_per_sig ON sig_memberships (sig_id)
  WHERE role = 'LEAD' AND status = 'APPROVED';
CREATE UNIQUE INDEX one_co_lead_per_sig ON sig_memberships (sig_id)
  WHERE role = 'CO_LEAD' AND status = 'APPROVED';

-- ---------------------------------------------------------------- applications for titles  [NEW]
-- A member applies; only the Chairperson decides.
CREATE TABLE position_requests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  position      position_kind NOT NULL,
  sig_id        uuid REFERENCES sigs(id) ON DELETE CASCADE,      -- required for SIG_LEAD / SIG_CO_LEAD
  reason        text NOT NULL DEFAULT '',
  status        membership_status NOT NULL DEFAULT 'PENDING',
  requested_at  timestamptz NOT NULL DEFAULT now(),
  decided_by    uuid REFERENCES users(id),
  decided_at    timestamptz,
  decision_note text,
  CHECK ((position IN ('SIG_LEAD', 'SIG_CO_LEAD')) = (sig_id IS NOT NULL))
);
CREATE UNIQUE INDEX one_pending_application ON position_requests
  (user_id, position, COALESCE(sig_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE status = 'PENDING';

-- ---------------------------------------------------------------- learning paths  [NEW]
CREATE TABLE learning_paths (
  id     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sig_id uuid NOT NULL REFERENCES sigs(id) ON DELETE CASCADE,
  name   text NOT NULL,                       -- e.g. "Core AI path" or sub-domain "Cryptography"
  UNIQUE (sig_id, name)
);

CREATE TABLE topics (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  path_id   uuid NOT NULL REFERENCES learning_paths(id) ON DELETE CASCADE,
  title     text NOT NULL,                    -- ML, DL, LSTM/GRU, Transformers ...
  position  smallint NOT NULL,
  UNIQUE (path_id, position)
);

CREATE TABLE topic_progress (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  topic_id   uuid NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  state      topic_state NOT NULL DEFAULT 'NOT_STARTED',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, topic_id)
);

-- ---------------------------------------------------------------- work
CREATE TABLE deliverables (                                                         -- [NEW] replaces ACM's client-side "grouped deliverable" guess
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sig_id      uuid NOT NULL REFERENCES sigs(id) ON DELETE CASCADE,
  created_by  uuid NOT NULL REFERENCES users(id),
  title       text NOT NULL,
  description text NOT NULL DEFAULT '',
  priority    task_priority NOT NULL DEFAULT 'MEDIUM',
  due_at      timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tasks (                                                                -- [ACM tasks] + [TF tasks]
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sig_id         uuid NOT NULL REFERENCES sigs(id) ON DELETE CASCADE,
  deliverable_id uuid REFERENCES deliverables(id) ON DELETE SET NULL,
  assignee_id    uuid NOT NULL REFERENCES users(id),
  created_by     uuid NOT NULL REFERENCES users(id),
  topic_id       uuid REFERENCES topics(id) ON DELETE SET NULL,
  parent_task_id uuid REFERENCES tasks(id) ON DELETE SET NULL,                      -- [TF]
  title          text NOT NULL,
  description    text NOT NULL DEFAULT '',
  priority       task_priority NOT NULL DEFAULT 'MEDIUM',
  status         task_status NOT NULL DEFAULT 'TODO',                               -- [TF]
  progress       smallint NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),    -- [TF]
  progress_mode  progress_mode NOT NULL DEFAULT 'MANUAL',                           -- [TF]
  category       text NOT NULL DEFAULT 'general',                                   -- [TF]
  tags           text[] NOT NULL DEFAULT '{}',                                      -- [TF]
  estimate_hours numeric(5,1),                                                      -- [TF]
  due_at         timestamptz,
  deadline_reminded_at timestamptz,                                                 -- [TF deadlineReminded]
  overdue_notified_at  timestamptz,                                                 -- [TF overdueNotified]
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  completed_at   timestamptz
);
CREATE INDEX tasks_assignee_due_idx ON tasks (assignee_id, due_at);
CREATE INDEX tasks_sig_idx ON tasks (sig_id);
CREATE INDEX tasks_deliverable_idx ON tasks (deliverable_id);

CREATE TABLE checklist_items (                                                      -- [ACM subtasks] = [TF subtasks]
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id      uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  title        text NOT NULL,
  position     smallint NOT NULL DEFAULT 0,
  is_completed boolean NOT NULL DEFAULT false,
  completed_at timestamptz
);
CREATE INDEX checklist_items_task_idx ON checklist_items (task_id);

CREATE TABLE task_comments (                                                        -- [TF]
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id    uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  author_id  uuid NOT NULL REFERENCES users(id),
  body       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE submissions (                                                          -- [NEW] the "evidence of work" record
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id        uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  author_id      uuid NOT NULL REFERENCES users(id),
  note           text NOT NULL DEFAULT '',
  proof_url      text,                                                              -- GitHub repo, notebook, document link
  created_at     timestamptz NOT NULL DEFAULT now(),
  review_status  review_status NOT NULL DEFAULT 'PENDING',
  reviewer_id    uuid REFERENCES users(id),
  review_comment text,
  reviewed_at    timestamptz
);
CREATE INDEX submissions_task_idx ON submissions (task_id);

-- ---------------------------------------------------------------- calendar & notifications
CREATE TABLE calendar_events (                                                      -- [NEW] calendar = tasks.due_at UNION calendar_events
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sig_id      uuid REFERENCES sigs(id) ON DELETE CASCADE,                           -- NULL = club-wide
  title       text NOT NULL,
  description text NOT NULL DEFAULT '',
  event_type  event_type NOT NULL DEFAULT 'EVENT',
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz,
  created_by  uuid NOT NULL REFERENCES users(id),
  CHECK (ends_at IS NULL OR ends_at >= starts_at)
);
CREATE INDEX calendar_events_start_idx ON calendar_events (starts_at);

CREATE TABLE notifications (                                                        -- [TF]
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       text NOT NULL,                  -- assign | deadline | overdue | review | membership | info
  body       text NOT NULL,
  task_id    uuid REFERENCES tasks(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at    timestamptz
);
CREATE INDEX notifications_user_unread_idx ON notifications (user_id, read_at);

-- ---------------------------------------------------------------- audit
CREATE TABLE audit_log (                                                            -- [TF activity] hardened for accountability
  id          bigserial PRIMARY KEY,
  actor_id    uuid REFERENCES users(id),
  action      text NOT NULL,                 -- member.removed | role.changed | chair.transferred | task.created ...
  target_type text NOT NULL,
  target_id   uuid,
  detail      jsonb NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_created_idx ON audit_log (created_at DESC);

-- ---------------------------------------------------------------- chapter features
CREATE TABLE announcements (                                                        -- [NEW] Chapter broadcasts
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title       text NOT NULL,
  content     text NOT NULL,
  urgency     text NOT NULL DEFAULT 'INFO',  -- INFO | WARNING | EVENT | SUCCESS
  pinned      boolean NOT NULL DEFAULT true,
  author_id   uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX announcements_pinned_idx ON announcements (pinned, created_at DESC);

CREATE TABLE topic_resources (                                                      -- [NEW] Learning resource vault
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id      uuid NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  title         text NOT NULL,
  url           text NOT NULL,
  resource_type text NOT NULL DEFAULT 'DOCS', -- DOCS | VIDEO | REPO | GUIDE | TOOL
  description   text NOT NULL DEFAULT '',
  created_by    uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX topic_resources_topic_idx ON topic_resources (topic_id);

CREATE TABLE daily_standups (                                                       -- [NEW] Daily check-in progress
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  standup_date   date NOT NULL,
  tasks_summary  text NOT NULL,
  is_blocked     boolean NOT NULL DEFAULT false,
  blockers       text,
  hours_spent    numeric(3, 1),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_user_standup_date UNIQUE (user_id, standup_date)
);
CREATE INDEX standups_date_idx ON daily_standups (standup_date DESC);
CREATE INDEX standups_user_idx ON daily_standups (user_id, standup_date DESC);

CREATE TABLE club_schedule (                                                        -- [NEW] Active/inactive days
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  date           date NOT NULL UNIQUE,
  is_active      boolean NOT NULL DEFAULT true,
  reason         text,
  created_by     uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX club_schedule_date_idx ON club_schedule (date);

CREATE TABLE personal_todos (                                                       -- [NEW] Self-contained TODOs
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title          text NOT NULL,
  tag            text NOT NULL DEFAULT 'Personal',
  priority       text NOT NULL DEFAULT 'MEDIUM',
  completed      boolean NOT NULL DEFAULT false,
  due_date       date,
  task_id        uuid REFERENCES tasks(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  completed_at   timestamptz
);
CREATE INDEX personal_todos_user_idx ON personal_todos (user_id, completed, created_at DESC);
