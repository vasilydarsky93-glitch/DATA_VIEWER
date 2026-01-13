"""Database session configuration."""

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, Session
from typing import Generator

from app.core.settings import settings
from app.db.base import Base


def create_db_engine():
    """Create database engine with production-ready settings."""
    # SQLite doesn't support connection pooling settings
    is_sqlite = settings.DATABASE_URL.startswith("sqlite")
    
    if is_sqlite:
        return create_engine(
            settings.DATABASE_URL,
            connect_args={"check_same_thread": False},
            echo=settings.DEBUG,
        )
    
    return create_engine(
        settings.DATABASE_URL,
        pool_pre_ping=True,  # Verify connections before use
        pool_size=settings.DB_POOL_SIZE,
        max_overflow=settings.DB_MAX_OVERFLOW,
        pool_timeout=settings.DB_POOL_TIMEOUT,
        pool_recycle=3600,  # Recycle connections after 1 hour
        echo=settings.DEBUG,  # SQL logging in debug mode only
    )


engine = create_db_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


def get_db() -> Generator[Session, None, None]:
    """Dependency for getting database sessions.
    
    Usage in FastAPI:
        @app.get("/items")
        def get_items(db: Session = Depends(get_db)):
            ...
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Initialize database.
    
    In production, this should only run Alembic migrations.
    For development, it can create tables directly.
    """
    if settings.is_development:
        # Development shortcut - create tables directly
        # WARNING: Do not use in production!
        Base.metadata.create_all(bind=engine)
    # In production, migrations are run via:
    # alembic upgrade head
