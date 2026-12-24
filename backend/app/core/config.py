from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = "postgresql+psycopg://acm:acm@localhost:5432/acm_tracker"
    secret_key: str = "dev-secret-change-me"
    access_token_minutes: int = 30
    refresh_token_days: int = 7
    cookie_secure: bool = False
    cors_origins: list[str] = ["http://localhost:5173"]
    app_base_url: str = "http://localhost:5173"
    club_timezone: str = "Asia/Kolkata"
    scheduler_enabled: bool = True
    reminder_lead_hours: int = 24
    seed_chair_email: str = "chair@acm-tracker.org"
    seed_chair_password: str = "ChangeMe123!"
    seed_chair_name: str = "Chairperson"

    rate_limiting_enabled: bool = True
    csrf_enabled: bool = True
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
