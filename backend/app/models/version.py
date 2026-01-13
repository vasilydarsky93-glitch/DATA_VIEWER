"""Version model for dataset versioning."""

import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship

from app.db.base import Base


class DatasetVersion(Base):
    """Snapshot of dataset at a point in time."""
    __tablename__ = "dataset_versions"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    dataset_id = Column(String(36), ForeignKey("datasets.id", ondelete="CASCADE"), nullable=False, index=True)
    version_number = Column(Integer, nullable=False)
    name = Column(String(255), nullable=True)  # Optional version name
    description = Column(Text, nullable=True)
    
    # Snapshot stats
    total_samples = Column(Integer, default=0)
    samples_with_output = Column(Integer, default=0)
    samples_with_tags = Column(Integer, default=0)
    
    # Metadata
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    created_by = Column(String(255), nullable=True)  # User who created version
    
    # Store snapshot of sample data (for rollback)
    snapshot_data = Column(JSONB, nullable=True)  # List of sample snapshots
    
    # Relationships
    dataset = relationship("Dataset", back_populates="versions")


class SampleChange(Base):
    """Track individual sample changes for audit trail."""
    __tablename__ = "sample_changes"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    sample_id = Column(String(36), ForeignKey("samples.id", ondelete="CASCADE"), nullable=False, index=True)
    dataset_id = Column(String(36), ForeignKey("datasets.id", ondelete="CASCADE"), nullable=False, index=True)
    
    # Change info
    field_name = Column(String(100), nullable=False)  # 'output', 'tags', 'annotation', etc.
    old_value = Column(JSONB, nullable=True)
    new_value = Column(JSONB, nullable=True)
    
    # Metadata
    changed_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    changed_by = Column(String(255), nullable=True)
    change_source = Column(String(50), nullable=True)  # 'manual', 'llm_agent', 'import', etc.
    
    # Relationships
    sample = relationship("Sample", back_populates="changes")


class ABTestRun(Base):
    """A/B test run comparing multiple LLM models."""
    __tablename__ = "ab_test_runs"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    dataset_id = Column(String(36), ForeignKey("datasets.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    
    # Test configuration
    task_type = Column(String(50), nullable=False)  # 'tags', 'output', 'annotation', 'all'
    sample_limit = Column(Integer, nullable=True)
    
    # Models being compared
    models_config = Column(JSONB, nullable=False)  # List of {provider, model, config}
    
    # Results
    status = Column(String(50), default="pending")  # pending, running, completed, failed
    results = Column(JSONB, nullable=True)  # {model_name: {metrics, samples}}
    winner = Column(String(255), nullable=True)  # Best performing model
    
    # Timing
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    
    # Relationships
    dataset = relationship("Dataset", back_populates="ab_tests")


class AuditLog(Base):
    """Audit log for tracking all user actions."""
    __tablename__ = "audit_logs"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    
    # Action info
    action = Column(String(100), nullable=False)  # 'create_dataset', 'update_sample', 'run_llm_agent', etc.
    entity_type = Column(String(50), nullable=False)  # 'dataset', 'sample', 'user', 'ab_test', etc.
    entity_id = Column(String(36), nullable=True)
    
    # User info
    user_id = Column(String(36), nullable=True)
    user_email = Column(String(255), nullable=True)
    
    # Details
    details = Column(JSONB, nullable=True)  # Additional action details
    ip_address = Column(String(50), nullable=True)
    user_agent = Column(String(500), nullable=True)
    
    # Timestamp
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), index=True)
