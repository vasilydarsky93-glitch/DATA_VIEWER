"""Import job model."""

import enum
import uuid
from datetime import datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import String, DateTime, Enum, ForeignKey, Text, Index
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.dataset import Dataset


class ImportStatus(str, enum.Enum):
    """Status of an import job."""
    pending = "pending"
    running = "running"
    succeeded = "succeeded"
    failed = "failed"


class ImportJob(Base):
    """Track file import operations."""
    
    __tablename__ = "import_jobs"
    
    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    dataset_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("datasets.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    status: Mapped[ImportStatus] = mapped_column(
        Enum(ImportStatus),
        nullable=False,
        default=ImportStatus.pending,
        index=True,
    )
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    s3_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    
    # Row counts for tracking
    rows_total: Mapped[int | None] = mapped_column(nullable=True)
    rows_imported: Mapped[int | None] = mapped_column(nullable=True)
    
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    
    # Relationships
    dataset: Mapped["Dataset"] = relationship("Dataset", back_populates="import_jobs")
    
    __table_args__ = (
        Index("ix_import_jobs_dataset_status", "dataset_id", "status"),
    )
    
    def __repr__(self) -> str:
        return f"<ImportJob(id={self.id}, dataset_id={self.dataset_id}, status={self.status})>"
