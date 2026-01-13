"""Sample model."""

import uuid
from datetime import datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import String, DateTime, ForeignKey, Index
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.dataset import Dataset


class Sample(Base):
    """Individual data sample within a dataset."""
    
    __tablename__ = "samples"
    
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
    
    input: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    output: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    ground_truth: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    sample_metadata: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True,
    )
    
    # Relationships
    dataset: Mapped["Dataset"] = relationship("Dataset", back_populates="samples")
    changes = relationship("SampleChange", back_populates="sample", lazy="dynamic")
    
    __table_args__ = (
        Index("ix_samples_dataset_created", "dataset_id", "created_at"),
    )
    
    def to_dict(self) -> dict:
        """Convert sample to dictionary representation."""
        return {
            "id": self.id,
            "dataset_id": self.dataset_id,
            "input": self.input,
            "output": self.output,
            "ground_truth": self.ground_truth,
            "metadata": self.sample_metadata,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
    
    def __repr__(self) -> str:
        return f"<Sample(id={self.id}, dataset_id={self.dataset_id})>"
