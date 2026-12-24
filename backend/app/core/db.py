from pathlib import Path

from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from .config import settings

engine = create_engine(settings.database_url, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

SCHEMA_FILE = Path(__file__).resolve().parents[3] / "db" / "schema.sql"


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_schema(eng=None, schema_file: Path | None = None) -> bool:
    """Apply db/schema.sql if the database is empty. Returns True if applied."""
    eng = eng or engine
    sql_path = schema_file or SCHEMA_FILE
    applied = False
    with eng.connect() as conn:
        if not conn.execute(text("select to_regclass('public.users')")).scalar():
            # psycopg only accepts a multi-statement script when it is sent with no parameters,
            # so run the schema file through the raw DBAPI connection.
            raw = eng.raw_connection()
            try:
                with raw.cursor() as cur:
                    cur.execute(sql_path.read_text())
                raw.commit()
                applied = True
            finally:
                raw.close()

    # Ensure incremental tables exist for backward compatibility with existing databases
    with eng.begin() as conn:
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS announcements (
              id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
              title       text NOT NULL,
              content     text NOT NULL,
              urgency     text NOT NULL DEFAULT 'INFO',
              pinned      boolean NOT NULL DEFAULT true,
              author_id   uuid REFERENCES users(id) ON DELETE SET NULL,
              created_at  timestamptz NOT NULL DEFAULT now()
            );
            CREATE INDEX IF NOT EXISTS announcements_pinned_idx ON announcements (pinned, created_at DESC);

            CREATE TABLE IF NOT EXISTS topic_resources (
              id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
              topic_id      uuid NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
              title         text NOT NULL,
              url           text NOT NULL,
              resource_type text NOT NULL DEFAULT 'DOCS',
              description   text NOT NULL DEFAULT '',
              created_by    uuid REFERENCES users(id) ON DELETE SET NULL,
              created_at    timestamptz NOT NULL DEFAULT now()
            );
            CREATE INDEX IF NOT EXISTS topic_resources_topic_idx ON topic_resources (topic_id);

            -- Portfolio profile extensions
            ALTER TABLE users ADD COLUMN IF NOT EXISTS bio text;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS linkedin_url text;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS skills text[] DEFAULT '{}';
            ALTER TABLE users ADD COLUMN IF NOT EXISTS is_portfolio_public boolean DEFAULT true;

            -- Daily Standup Check-in table
            CREATE TABLE IF NOT EXISTS daily_standups (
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
            CREATE INDEX IF NOT EXISTS standups_date_idx ON daily_standups (standup_date DESC);
            CREATE INDEX IF NOT EXISTS standups_user_idx ON daily_standups (user_id, standup_date DESC);

            -- Club active/inactive day schedule
            CREATE TABLE IF NOT EXISTS club_schedule (
              id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
              date           date NOT NULL UNIQUE,
              is_active      boolean NOT NULL DEFAULT true,
              reason         text,
              created_by     uuid REFERENCES users(id) ON DELETE SET NULL,
              created_at     timestamptz NOT NULL DEFAULT now()
            );
            CREATE INDEX IF NOT EXISTS club_schedule_date_idx ON club_schedule (date);

            -- Personalized self-contained TODOs
            CREATE TABLE IF NOT EXISTS personal_todos (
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
            CREATE INDEX IF NOT EXISTS personal_todos_user_idx ON personal_todos (user_id, completed, created_at DESC);
        """))

    return applied
