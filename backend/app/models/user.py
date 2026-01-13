"""User model for authentication and authorization."""

import uuid
from datetime import datetime, timezone
from enum import Enum
from sqlalchemy import Column, String, DateTime, Boolean, Enum as SQLEnum

from app.db.base import Base


class UserRole(str, Enum):
    """User roles."""
    admin = "admin"  # Full access
    manager = "manager"  # Can view dashboard, manage datasets
    annotator = "annotator"  # Can edit samples, add tags
    viewer = "viewer"  # Read-only access


class User(Base):
    """User account."""
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    email = Column(String(255), unique=True, nullable=False, index=True)
    username = Column(String(100), unique=True, nullable=False, index=True)
    hashed_password = Column(String(255), nullable=False)
    
    # Profile
    full_name = Column(String(255), nullable=True)
    role = Column(SQLEnum(UserRole), default=UserRole.annotator, nullable=False)
    
    # Status
    is_active = Column(Boolean, default=True)
    is_superuser = Column(Boolean, default=False)
    
    # Timestamps
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    last_login = Column(DateTime(timezone=True), nullable=True)
    
    def has_permission(self, action: str) -> bool:
        """Check if user has permission for action."""
        if self.is_superuser or self.role == UserRole.admin:
            return True
        
        permissions = {
            UserRole.manager: ['view', 'create', 'edit', 'delete', 'export', 'dashboard', 'llm'],
            UserRole.annotator: ['view', 'edit', 'export', 'llm'],
            UserRole.viewer: ['view', 'export'],
        }
        
        return action in permissions.get(self.role, [])
