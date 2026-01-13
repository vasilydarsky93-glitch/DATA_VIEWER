"""Sample API routes."""

from fastapi import APIRouter, HTTPException, Depends, Body
from sqlalchemy import select
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified
from pydantic import BaseModel
from typing import Any

from app.db.session import get_db
from app.models.sample import Sample

router = APIRouter()


class SampleUpdate(BaseModel):
    """Schema for updating a sample."""
    output: dict | None = None
    tags: list[str] | None = None
    annotation: str | None = None


class BulkTagUpdate(BaseModel):
    """Schema for bulk tag update."""
    sample_ids: list[str]
    tags: list[str]
    action: str = "add"  # "add" or "remove" or "set"


@router.get("/{sample_id}")
def get_sample(
    sample_id: str,
    db: Session = Depends(get_db),
):
    """Get a single sample by ID."""
    sample = db.get(Sample, sample_id)
    if not sample:
        raise HTTPException(status_code=404, detail="Sample not found")
    return sample.to_dict()


@router.patch("/{sample_id}")
def update_sample(
    sample_id: str,
    update: SampleUpdate,
    db: Session = Depends(get_db),
):
    """Update a sample's output, tags, or annotation."""
    sample = db.get(Sample, sample_id)
    if not sample:
        raise HTTPException(status_code=404, detail="Sample not found")
    
    # Update output
    if update.output is not None:
        sample.output = update.output
    
    # Update metadata (tags, annotation)
    metadata = sample.sample_metadata or {}
    
    if update.tags is not None:
        metadata["tags"] = update.tags
    
    if update.annotation is not None:
        metadata["annotation"] = update.annotation
    
    sample.sample_metadata = metadata
    flag_modified(sample, 'sample_metadata')  # Mark JSONB as modified
    
    db.commit()
    db.refresh(sample)
    return sample.to_dict()


@router.post("/{sample_id}/tags")
def add_tags(
    sample_id: str,
    tags: list[str] = Body(..., embed=True),
    db: Session = Depends(get_db),
):
    """Add tags to a sample."""
    sample = db.get(Sample, sample_id)
    if not sample:
        raise HTTPException(status_code=404, detail="Sample not found")
    
    metadata = sample.sample_metadata or {}
    existing_tags = set(metadata.get("tags", []))
    existing_tags.update(tags)
    metadata["tags"] = list(existing_tags)
    sample.sample_metadata = metadata
    flag_modified(sample, 'sample_metadata')
    
    db.commit()
    db.refresh(sample)
    return sample.to_dict()


@router.delete("/{sample_id}/tags/{tag}")
def remove_tag(
    sample_id: str,
    tag: str,
    db: Session = Depends(get_db),
):
    """Remove a tag from a sample."""
    sample = db.get(Sample, sample_id)
    if not sample:
        raise HTTPException(status_code=404, detail="Sample not found")
    
    metadata = sample.sample_metadata or {}
    current_tags = metadata.get("tags", [])
    if tag in current_tags:
        current_tags.remove(tag)
        metadata["tags"] = current_tags
        sample.sample_metadata = metadata
        flag_modified(sample, 'sample_metadata')
        db.commit()
        db.refresh(sample)
    
    return sample.to_dict()


@router.post("/bulk/tags")
def bulk_update_tags(
    update: BulkTagUpdate,
    db: Session = Depends(get_db),
):
    """Bulk update tags for multiple samples."""
    updated = []
    
    for sample_id in update.sample_ids:
        sample = db.get(Sample, sample_id)
        if not sample:
            continue
        
        metadata = sample.sample_metadata or {}
        existing_tags = set(metadata.get("tags", []))
        
        if update.action == "add":
            existing_tags.update(update.tags)
        elif update.action == "remove":
            existing_tags -= set(update.tags)
        elif update.action == "set":
            existing_tags = set(update.tags)
        
        metadata["tags"] = list(existing_tags)
        sample.sample_metadata = metadata
        flag_modified(sample, 'sample_metadata')
        updated.append(sample_id)
    
    db.commit()
    
    return {"updated": len(updated), "sample_ids": updated}


@router.delete("/{sample_id}", status_code=204)
def delete_sample(
    sample_id: str,
    db: Session = Depends(get_db),
):
    """Delete a sample."""
    sample = db.get(Sample, sample_id)
    if not sample:
        raise HTTPException(status_code=404, detail="Sample not found")
    
    db.delete(sample)
    db.commit()
