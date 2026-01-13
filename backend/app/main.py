"""AI Data Viewer - FastAPI Application."""

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import router as v1_router
from app.core.logging import setup_logging, get_logger
from app.core.middleware import (
    LoggingMiddleware,
    RateLimitMiddleware,
    RequestIDMiddleware,
)
from app.core.settings import settings
from app.db.session import init_db
from app.s3.client import ensure_bucket

# Setup logging
setup_logging(level=settings.LOG_LEVEL, format_type=settings.LOG_FORMAT)
logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan handler for startup and shutdown events."""
    # Startup
    logger.info(
        "Starting AI Data Viewer API",
        extra={"env": settings.APP_ENV, "debug": settings.DEBUG},
    )
    
    try:
        init_db()
        logger.info("Database initialized")
    except Exception as e:
        logger.error("Failed to initialize database", extra={"error": str(e)})
        raise

    try:
        ensure_bucket()
        logger.info("S3 bucket ensured", extra={"bucket": settings.S3_BUCKET})
    except Exception as e:
        logger.error("Failed to ensure S3 bucket", extra={"error": str(e)})
        raise

    logger.info("Application startup complete")
    
    yield
    
    # Shutdown
    logger.info("Shutting down AI Data Viewer API")


# Create FastAPI application
app = FastAPI(
    title="AI Data Viewer API",
    description="API for managing AI evaluation datasets and samples",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs" if settings.is_development else None,
    redoc_url="/redoc" if settings.is_development else None,
    openapi_url="/openapi.json" if settings.is_development else None,
)

# Add middleware (order matters - first added is outermost)
# Rate limiting
if settings.is_production:
    app.add_middleware(
        RateLimitMiddleware,
        requests_limit=settings.RATE_LIMIT_REQUESTS,
        window_seconds=settings.RATE_LIMIT_WINDOW,
    )

# Logging
app.add_middleware(LoggingMiddleware)

# Request ID
app.add_middleware(RequestIDMiddleware)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ALLOW_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "PATCH"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
    expose_headers=["X-Request-ID", "X-RateLimit-Limit", "X-RateLimit-Remaining"],
)


# Exception handlers
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Global exception handler for unhandled errors."""
    request_id = getattr(request.state, "request_id", "unknown")
    
    logger.error(
        "Unhandled exception",
        extra={
            "request_id": request_id,
            "path": request.url.path,
            "error": str(exc),
            "error_type": type(exc).__name__,
        },
        exc_info=True,
    )
    
    # Don't expose internal errors in production
    if settings.is_production:
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "detail": "Internal server error",
                "request_id": request_id,
            },
        )
    
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "detail": str(exc),
            "error_type": type(exc).__name__,
            "request_id": request_id,
        },
    )


# Include API routers
app.include_router(v1_router, prefix="/api/v1")


# Health check endpoints
@app.get("/health", tags=["health"])
def health():
    """Basic health check endpoint."""
    return {"status": "ok", "env": settings.APP_ENV}


@app.get("/healthz", tags=["health"])
def healthz():
    """Kubernetes-style liveness probe."""
    return {"status": "ok"}


@app.get("/ready", tags=["health"])
def ready():
    """Kubernetes-style readiness probe.
    
    Checks if the application is ready to serve traffic.
    """
    from sqlalchemy import text
    from app.db.session import engine
    
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception as e:
        logger.error("Database health check failed", extra={"error": str(e)})
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"status": "error", "detail": "Database unavailable"},
        )
    
    return {"status": "ok", "database": "connected"}


if __name__ == "__main__":
    import uvicorn
    
    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=8000,
        reload=settings.is_development,
        log_level=settings.LOG_LEVEL.lower(),
        access_log=settings.is_development,
    )
