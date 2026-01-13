"""Audit Log API routes."""

from datetime import datetime
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import desc

from app.db.session import get_db
from app.models.version import AuditLog
from app.core.logging import get_logger

logger = get_logger(__name__)

router = APIRouter(prefix="/audit", tags=["audit"])


@router.get("")
async def get_audit_logs(
    entity_type: str | None = None,
    entity_id: str | None = None,
    action: str | None = None,
    user_id: str | None = None,
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    """Get audit logs with optional filters."""
    query = db.query(AuditLog)
    
    if entity_type:
        query = query.filter(AuditLog.entity_type == entity_type)
    if entity_id:
        query = query.filter(AuditLog.entity_id == entity_id)
    if action:
        query = query.filter(AuditLog.action == action)
    if user_id:
        query = query.filter(AuditLog.user_id == user_id)
    
    total = query.count()
    logs = query.order_by(desc(AuditLog.created_at)).offset(offset).limit(limit).all()
    
    return {
        'items': [
            {
                'id': log.id,
                'action': log.action,
                'entity_type': log.entity_type,
                'entity_id': log.entity_id,
                'user_id': log.user_id,
                'user_email': log.user_email,
                'details': log.details,
                'ip_address': log.ip_address,
                'created_at': log.created_at,
            }
            for log in logs
        ],
        'total': total,
        'limit': limit,
        'offset': offset,
    }


@router.get("/actions")
async def get_available_actions():
    """Get list of available action types for filtering."""
    return {
        'actions': [
            'create_dataset',
            'delete_dataset',
            'import_dataset',
            'export_dataset',
            'update_sample',
            'delete_sample',
            'add_tags',
            'remove_tags',
            'run_llm_agent',
            'create_version',
            'restore_version',
            'create_ab_test',
            'user_login',
            'user_register',
        ]
    }


def log_action(
    db: Session,
    action: str,
    entity_type: str,
    entity_id: str | None = None,
    user_id: str | None = None,
    user_email: str | None = None,
    details: dict | None = None,
    ip_address: str | None = None,
    user_agent: str | None = None,
):
    """Helper function to create audit log entry."""
    log = AuditLog(
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        user_id=user_id,
        user_email=user_email,
        details=details,
        ip_address=ip_address,
        user_agent=user_agent,
    )
    db.add(log)
    # Don't commit here - let the caller handle the transaction
    return log
