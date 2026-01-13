from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator, computed_field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings with validation for production readiness."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # Application
    APP_ENV: Literal["dev", "staging", "production"] = "dev"
    SECRET_KEY: str = Field(
        default="dev-secret-key-not-for-production",
        min_length=32,
        description="Secret key for signing tokens and sessions",
    )
    DEBUG: bool = False

    # Database
    DATABASE_URL: str = Field(
        ...,
        description="PostgreSQL connection string",
        examples=["postgresql+psycopg://user:pass@localhost:5432/db"],
    )
    DB_POOL_SIZE: int = Field(default=5, ge=1, le=50)
    DB_MAX_OVERFLOW: int = Field(default=10, ge=0, le=100)
    DB_POOL_TIMEOUT: int = Field(default=30, ge=1)

    # Redis
    REDIS_URL: str = "redis://localhost:6379/0"

    # S3 / MinIO
    S3_ENDPOINT: str = "http://localhost:9000"
    S3_ACCESS_KEY: str = "minio"
    S3_SECRET_KEY: str = Field(default="minio12345", min_length=8)
    S3_BUCKET: str = "aidv"
    S3_REGION: str = "us-east-1"

    # CORS - stored as string, parsed to list via computed_field
    CORS_ALLOW_ORIGINS_STR: str = Field(
        default="http://localhost:5173,http://127.0.0.1:5173",
        alias="CORS_ALLOW_ORIGINS",
    )

    # Rate Limiting
    RATE_LIMIT_REQUESTS: int = Field(default=100, ge=1)
    RATE_LIMIT_WINDOW: int = Field(default=60, ge=1, description="Window in seconds")

    # File Upload
    MAX_UPLOAD_SIZE_MB: int = Field(default=100, ge=1, le=1000)

    # Logging
    LOG_LEVEL: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"
    LOG_FORMAT: Literal["json", "text"] = "json"

    # LLM API Keys (optional)
    OPENAI_API_KEY: str | None = None
    ANTHROPIC_API_KEY: str | None = None

    @computed_field
    @property
    def CORS_ALLOW_ORIGINS(self) -> list[str]:
        """Parse CORS origins from comma-separated string."""
        value = self.CORS_ALLOW_ORIGINS_STR
        if not value:
            return []
        # Handle JSON array format
        if value.startswith("["):
            import json
            try:
                return json.loads(value)
            except json.JSONDecodeError:
                pass
        # Handle comma-separated format
        return [origin.strip() for origin in value.split(",") if origin.strip()]

    @property
    def is_production(self) -> bool:
        return self.APP_ENV == "production"

    @property
    def is_development(self) -> bool:
        return self.APP_ENV == "dev"

    @property
    def max_upload_bytes(self) -> int:
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024

    def validate_production_settings(self) -> None:
        """Validate that production has proper security settings."""
        if self.is_production:
            if self.SECRET_KEY == "dev-secret-key-not-for-production":
                raise ValueError("SECRET_KEY must be changed in production")
            if self.DEBUG:
                raise ValueError("DEBUG must be False in production")
            if "localhost" in str(self.CORS_ALLOW_ORIGINS):
                import warnings
                warnings.warn("CORS_ALLOW_ORIGINS contains localhost in production")


@lru_cache
def get_settings() -> Settings:
    """Get cached settings instance."""
    settings = Settings()
    settings.validate_production_settings()
    return settings


settings = get_settings()
