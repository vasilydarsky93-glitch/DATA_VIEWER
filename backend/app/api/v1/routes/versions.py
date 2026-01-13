"""Versioning API routes for dataset snapshots and history."""

from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.dataset import Dataset
from app.models.sample import Sample
from app.models.version import DatasetVersion, SampleChange
from app.core.logging import get_logger

logger = get_logger(__name__)

router = APIRouter(prefix="/versions", tags=["versions"])


class CreateVersionRequest(BaseModel):
    """Request to create a dataset version."""
    name: str | None = None
    description: str | None = None


class VersionResponse(BaseModel):
    """Version response."""
    id: str
    dataset_id: str
    version_number: int
    name: str | None
    description: str | None
    total_samples: int
    samples_with_output: int
    samples_with_tags: int
    created_at: datetime
    created_by: str | None


class ChangeResponse(BaseModel):
    """Sample change response."""
    id: str
    sample_id: str
    field_name: str
    old_value: dict | None
    new_value: dict | None
    changed_at: datetime
    changed_by: str | None
    change_source: str | None


@router.get("/datasets/{dataset_id}")
async def list_versions(
    dataset_id: str,
    db: Session = Depends(get_db),
):
    """List all versions of a dataset."""
    dataset = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found")
    
    versions = db.query(DatasetVersion).filter(
        DatasetVersion.dataset_id == dataset_id
    ).order_by(DatasetVersion.version_number.desc()).all()
    
    return {
        'dataset_id': dataset_id,
        'dataset_name': dataset.name,
        'versions': [
            {
                'id': v.id,
                'version_number': v.version_number,
                'name': v.name,
                'description': v.description,
                'total_samples': v.total_samples,
                'samples_with_output': v.samples_with_output,
                'samples_with_tags': v.samples_with_tags,
                'created_at': v.created_at,
                'created_by': v.created_by,
            }
            for v in versions
        ],
    }


@router.post("/datasets/{dataset_id}")
async def create_version(
    dataset_id: str,
    request: CreateVersionRequest,
    db: Session = Depends(get_db),
):
    """Create a new version (snapshot) of the dataset."""
    dataset = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found")
    
    # Get current version number
    last_version = db.query(DatasetVersion).filter(
        DatasetVersion.dataset_id == dataset_id
    ).order_by(DatasetVersion.version_number.desc()).first()
    
    next_version = (last_version.version_number + 1) if last_version else 1
    
    # Get samples for snapshot
    samples = db.query(Sample).filter(Sample.dataset_id == dataset_id).all()
    
    # Calculate stats
    total = len(samples)
    with_output = sum(1 for s in samples if s.output)
    with_tags = sum(1 for s in samples if s.sample_metadata and s.sample_metadata.get('tags'))
    
    # Create snapshot data (store sample states)
    snapshot = [
        {
            'id': s.id,
            'input': s.input,
            'output': s.output,
            'ground_truth': s.ground_truth,
            'sample_metadata': s.sample_metadata,
        }
        for s in samples
    ]
    
    # Create version
    version = DatasetVersion(
        dataset_id=dataset_id,
        version_number=next_version,
        name=request.name or f"Версия {next_version}",
        description=request.description,
        total_samples=total,
        samples_with_output=with_output,
        samples_with_tags=with_tags,
        snapshot_data=snapshot,
    )
    
    db.add(version)
    db.commit()
    db.refresh(version)
    
    return {
        'id': version.id,
        'version_number': version.version_number,
        'name': version.name,
        'description': version.description,
        'total_samples': version.total_samples,
        'samples_with_output': version.samples_with_output,
        'created_at': version.created_at,
        'message': f'Создана версия {version.version_number}',
    }


@router.post("/datasets/{dataset_id}/rollback/{version_id}")
async def rollback_to_version(
    dataset_id: str,
    version_id: str,
    db: Session = Depends(get_db),
):
    """Rollback dataset to a previous version."""
    dataset = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found")
    
    version = db.query(DatasetVersion).filter(
        DatasetVersion.id == version_id,
        DatasetVersion.dataset_id == dataset_id,
    ).first()
    if not version:
        raise HTTPException(status_code=404, detail="Version not found")
    
    if not version.snapshot_data:
        raise HTTPException(status_code=400, detail="Version has no snapshot data")
    
    # Create a new version before rollback (safety snapshot)
    # ... (could add auto-snapshot before rollback)
    
    # Restore samples from snapshot
    snapshot_by_id = {s['id']: s for s in version.snapshot_data}
    
    samples = db.query(Sample).filter(Sample.dataset_id == dataset_id).all()
    restored = 0
    
    for sample in samples:
        if sample.id in snapshot_by_id:
            snap = snapshot_by_id[sample.id]
            sample.output = snap.get('output')
            sample.ground_truth = snap.get('ground_truth')
            sample.sample_metadata = snap.get('sample_metadata', {})
            restored += 1
    
    db.commit()
    
    return {
        'message': f'Восстановлено до версии {version.version_number}',
        'version_name': version.name,
        'samples_restored': restored,
    }


@router.get("/datasets/{dataset_id}/history")
async def get_change_history(
    dataset_id: str,
    limit: int = 100,
    db: Session = Depends(get_db),
):
    """Get change history for a dataset."""
    dataset = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found")
    
    changes = db.query(SampleChange).filter(
        SampleChange.dataset_id == dataset_id
    ).order_by(SampleChange.changed_at.desc()).limit(limit).all()
    
    return {
        'dataset_id': dataset_id,
        'total_changes': len(changes),
        'changes': [
            {
                'id': c.id,
                'sample_id': c.sample_id,
                'field_name': c.field_name,
                'old_value': c.old_value,
                'new_value': c.new_value,
                'changed_at': c.changed_at,
                'changed_by': c.changed_by,
                'change_source': c.change_source,
            }
            for c in changes
        ],
    }


@router.get("/samples/{sample_id}/history")
async def get_sample_history(
    sample_id: str,
    db: Session = Depends(get_db),
):
    """Get change history for a specific sample."""
    sample = db.query(Sample).filter(Sample.id == sample_id).first()
    if not sample:
        raise HTTPException(status_code=404, detail="Sample not found")
    
    changes = db.query(SampleChange).filter(
        SampleChange.sample_id == sample_id
    ).order_by(SampleChange.changed_at.desc()).all()
    
    return {
        'sample_id': sample_id,
        'total_changes': len(changes),
        'changes': [
            {
                'id': c.id,
                'field_name': c.field_name,
                'old_value': c.old_value,
                'new_value': c.new_value,
                'changed_at': c.changed_at,
                'changed_by': c.changed_by,
                'change_source': c.change_source,
            }
            for c in changes
        ],
    }


def record_change(
    db: Session,
    sample_id: str,
    dataset_id: str,
    field_name: str,
    old_value,
    new_value,
    changed_by: str | None = None,
    change_source: str = "manual",
):
    """Record a sample change for audit trail."""
    change = SampleChange(
        sample_id=sample_id,
        dataset_id=dataset_id,
        field_name=field_name,
        old_value=old_value,
        new_value=new_value,
        changed_by=changed_by,
        change_source=change_source,
    )
    db.add(change)
