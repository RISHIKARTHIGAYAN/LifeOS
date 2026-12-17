from functools import lru_cache
from typing import Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    environment: Literal["development", "test", "staging", "production"] = "development"
    app_name: str = "LifeOS API"
    app_version: str = "0.1.0"
    api_v1_prefix: str = "/api/v1"
    log_level: str = "INFO"

    cors_origins: str = (
        "http://localhost:3000,http://127.0.0.1:3000,"
        "http://localhost:3100,http://127.0.0.1:3100"
    )

    database_url: str = "postgresql+asyncpg://lifeos:lifeos_dev_password_change_me@localhost:5432/lifeos"
    test_database_url: str = ""

    # --- Self-Managed Authentication (Phase 6) ---
    jwt_secret_key: str = ""
    jwt_algorithm: str = "HS256"
    jwt_issuer: str = "lifeos-api"
    jwt_audience: str = "lifeos-web"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 14
    refresh_cookie_name: str = "lifeos_refresh_token"
    refresh_cookie_secure: bool | None = None
    refresh_cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    email_verification_token_expire_hours: int = 24
    password_reset_token_expire_minutes: int = 30
    auth_max_failed_attempts: int = 5
    auth_lockout_minutes: int = 15
    frontend_base_url: str = "http://localhost:3000"

    # --- Private Filesystem Storage (extensible to S3) ---
    storage_backend: Literal["local", "s3"] = "local"
    local_storage_dir: str = ".local_storage"
    local_export_dir: str = ".local_exports"
    local_signed_url_secret: str = ""
    signed_url_ttl_seconds: int = 120
    export_ttl_seconds: int = 300
    account_delete_max_auth_age_seconds: int = 1800
    max_upload_size_bytes: int = 10 * 1024 * 1024  # 10 MB

    llm_provider: str = "gemini"
    llm_api_key: str = ""
    llm_model: str = "gemini-2.0-flash"
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    llm_timeout_seconds: int = 15
    ocr_provider: str = "tesseract"

    resend_api_key: str = ""
    email_from_address: str = "LifeOS <notifications@lifeos.local>"
    email_timeout_seconds: int = 15

    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_subject: str = "mailto:notifications@lifeos.local"

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def is_refresh_cookie_secure(self) -> bool:
        if self.refresh_cookie_secure is not None:
            return self.refresh_cookie_secure
        return self.environment in {"staging", "production"}

    @field_validator("log_level")
    @classmethod
    def normalize_log_level(cls, value: str) -> str:
        return value.upper()


@lru_cache
def get_settings() -> Settings:
    return Settings()
