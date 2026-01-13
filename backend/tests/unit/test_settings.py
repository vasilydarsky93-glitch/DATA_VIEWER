"""Tests for settings configuration."""

import pytest


class TestSettings:
    """Tests for application settings properties."""

    def test_cors_origins_parsing_string(self):
        """Test CORS origins parsing from comma-separated string."""
        from app.core.settings import Settings
        
        settings = Settings(
            DATABASE_URL="sqlite:///:memory:",
            CORS_ALLOW_ORIGINS="http://localhost:3000,http://localhost:5173"
        )
        assert "http://localhost:3000" in settings.CORS_ALLOW_ORIGINS
        assert "http://localhost:5173" in settings.CORS_ALLOW_ORIGINS

    def test_max_upload_bytes(self):
        """Test max upload bytes calculation."""
        from app.core.settings import Settings
        
        settings = Settings(
            DATABASE_URL="sqlite:///:memory:",
            MAX_UPLOAD_SIZE_MB=50
        )
        assert settings.max_upload_bytes == 50 * 1024 * 1024

    def test_is_production(self):
        """Test is_production property."""
        from app.core.settings import Settings
        
        settings = Settings(
            APP_ENV="production",
            DATABASE_URL="sqlite:///:memory:",
            SECRET_KEY="production-secret-key-at-least-32-characters",
        )
        assert settings.is_production is True
        assert settings.is_development is False

    def test_is_development(self):
        """Test is_development property."""
        from app.core.settings import Settings
        
        settings = Settings(
            APP_ENV="dev",
            DATABASE_URL="sqlite:///:memory:",
        )
        assert settings.is_development is True
        assert settings.is_production is False
