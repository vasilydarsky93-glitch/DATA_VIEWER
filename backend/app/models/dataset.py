"""Dataset model."""

import enum
import uuid
from datetime import datetime, timezone

from sqlalchemy import String, DateTime, Enum, Index
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class DatasetTaskType(str, enum.Enum):
    """Types of AI evaluation tasks."""
    classification = "classification"
    semantic = "semantic"
    generative = "generative"
    rag = "rag"
    agent = "agent"


class Dataset(Base):
    """Dataset containing samples for AI evaluation."""
    
    __tablename__ = "datasets"
    
    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    task_type: Mapped[DatasetTaskType] = mapped_column(
        Enum(DatasetTaskType),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True,
    )
    
    # Relationships
    samples = relationship("Sample", back_populates="dataset", lazy="dynamic")
    import_jobs = relationship("ImportJob", back_populates="dataset", lazy="dynamic")
    versions = relationship("DatasetVersion", back_populates="dataset", lazy="dynamic")
    ab_tests = relationship("ABTestRun", back_populates="dataset", lazy="dynamic")
    
    __table_args__ = (
        Index("ix_datasets_task_type_created", "task_type", "created_at"),
    )
    
    def __repr__(self) -> str:
        return f"<Dataset(id={self.id}, name={self.name}, task_type={self.task_type})>"
