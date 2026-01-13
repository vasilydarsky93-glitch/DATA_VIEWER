"""Dataset API routes."""

import io
import csv
from fastapi import APIRouter, UploadFile, File, Form, HTTPException, Depends, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import select, func, case
from sqlalchemy.orm import Session

from app.core.settings import settings
from app.db.session import get_db
from app.models.dataset import Dataset, DatasetTaskType
from app.models.import_job import ImportJob, ImportStatus
from app.models.sample import Sample
from app.services.ingestion import ingest_file_to_dataset
from app.schemas.datasets import DatasetOut, DatasetListOut

router = APIRouter()


@router.get("", response_model=DatasetListOut)
def list_datasets(
    limit: int = 50,
    offset: int = 0,
    db: Session = Depends(get_db),
):
    """List all datasets with pagination."""
    total = db.scalar(select(func.count()).select_from(Dataset))
    
    items = db.scalars(
        select(Dataset)
        .order_by(Dataset.created_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    
    return {"items": items, "count": total or 0}


@router.get("/{dataset_id}", response_model=DatasetOut)
def get_dataset(
    dataset_id: str,
    db: Session = Depends(get_db),
):
    """Get a single dataset by ID."""
    ds = db.get(Dataset, dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    return ds


@router.get("/{dataset_id}/samples")
def list_samples(
    dataset_id: str,
    limit: int = 50,
    offset: int = 0,
    search: str | None = None,
    has_output: bool | None = None,
    tag: str | None = None,
    db: Session = Depends(get_db),
):
    """List samples for a dataset with pagination and filtering."""
    ds = db.get(Dataset, dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    
    # Base query
    query = select(Sample).where(Sample.dataset_id == dataset_id)
    count_query = select(func.count()).select_from(Sample).where(Sample.dataset_id == dataset_id)
    
    # Search filter
    if search:
        search_filter = Sample.input.astext.ilike(f"%{search}%")
        query = query.where(search_filter)
        count_query = count_query.where(search_filter)
    
    # Output filter
    if has_output is not None:
        if has_output:
            output_filter = Sample.output.isnot(None)
        else:
            output_filter = Sample.output.is_(None)
        query = query.where(output_filter)
        count_query = count_query.where(output_filter)
    
    # Tag filter
    if tag:
        tag_filter = Sample.sample_metadata["tags"].astext.contains(tag)
        query = query.where(tag_filter)
        count_query = count_query.where(tag_filter)
    
    total = db.scalar(count_query)
    
    items = db.scalars(
        query
        .order_by(Sample.created_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    
    return {
        "items": [s.to_dict() for s in items],
        "count": total or 0,
    }


@router.delete("/{dataset_id}", status_code=204)
def delete_dataset(
    dataset_id: str,
    db: Session = Depends(get_db),
):
    """Delete a dataset and all its samples."""
    ds = db.get(Dataset, dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    
    db.delete(ds)
    db.commit()


@router.post("/import", response_model=DatasetOut)
def import_dataset(
    request: Request,
    name: str = Form(..., min_length=1, max_length=255),
    task_type: DatasetTaskType = Form(...),
    file: UploadFile = File(...),
    input_column: str | None = Form(None),
    output_column: str | None = Form(None),
    label_column: str | None = Form(None),
    db: Session = Depends(get_db),
):
    """Import a CSV/XLSX file as a new dataset."""
    filename = file.filename or "upload"
    allowed_extensions = {".csv", ".xlsx", ".xls"}
    if not any(filename.lower().endswith(ext) for ext in allowed_extensions):
        raise HTTPException(
            status_code=400,
            detail=f"Invalid file type. Allowed: {', '.join(allowed_extensions)}",
        )
    
    content_length = request.headers.get("content-length")
    if content_length and int(content_length) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File too large. Maximum size: {settings.MAX_UPLOAD_SIZE_MB}MB",
        )
    
    ds = Dataset(name=name, task_type=task_type)
    db.add(ds)
    db.flush()
    
    job = ImportJob(
        dataset_id=ds.id,
        status=ImportStatus.running,
        original_filename=filename,
    )
    db.add(job)
    db.flush()
    
    try:
        rows_imported = ingest_file_to_dataset(
            db=db,
            dataset=ds,
            job=job,
            upload=file,
            input_column=input_column,
            output_column=output_column,
            label_column=label_column,
        )
        job.status = ImportStatus.succeeded
        job.rows_imported = rows_imported
    except ValueError as e:
        job.status = ImportStatus.failed
        job.error = str(e)
        db.commit()
        raise HTTPException(status_code=400, detail=f"Import failed: {e}")
    except Exception as e:
        job.status = ImportStatus.failed
        job.error = str(e)
        db.commit()
        raise HTTPException(status_code=500, detail="Import failed due to internal error")
    
    db.commit()
    db.refresh(ds)
    return ds


@router.get("/{dataset_id}/stats")
def get_dataset_stats(
    dataset_id: str,
    db: Session = Depends(get_db),
):
    """Get detailed statistics for a dataset."""
    ds = db.get(Dataset, dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    
    # Get counts
    total_samples = db.scalar(
        select(func.count())
        .select_from(Sample)
        .where(Sample.dataset_id == dataset_id)
    ) or 0
    
    with_output = db.scalar(
        select(func.count())
        .select_from(Sample)
        .where(Sample.dataset_id == dataset_id)
        .where(Sample.output.isnot(None))
    ) or 0
    
    with_ground_truth = db.scalar(
        select(func.count())
        .select_from(Sample)
        .where(Sample.dataset_id == dataset_id)
        .where(Sample.ground_truth.isnot(None))
    ) or 0
    
    # Get all tags
    samples_with_tags = db.scalars(
        select(Sample.sample_metadata)
        .where(Sample.dataset_id == dataset_id)
    ).all()
    
    all_tags = {}
    for meta in samples_with_tags:
        if meta and "tags" in meta:
            for tag in meta.get("tags", []):
                all_tags[tag] = all_tags.get(tag, 0) + 1
    
    return {
        "dataset_id": dataset_id,
        "name": ds.name,
        "task_type": ds.task_type,
        "created_at": ds.created_at.isoformat(),
        "total_samples": total_samples,
        "with_output": with_output,
        "without_output": total_samples - with_output,
        "with_ground_truth": with_ground_truth,
        "completion_rate": round(with_output / total_samples * 100, 1) if total_samples > 0 else 0,
        "tags": all_tags,
    }


@router.get("/{dataset_id}/export")
def export_dataset(
    dataset_id: str,
    format: str = "csv",
    db: Session = Depends(get_db),
):
    """Export dataset to CSV format."""
    ds = db.get(Dataset, dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    
    samples = db.scalars(
        select(Sample)
        .where(Sample.dataset_id == dataset_id)
        .order_by(Sample.created_at)
    ).all()
    
    # Create CSV in memory
    output = io.StringIO()
    writer = csv.writer(output)
    
    # Header
    writer.writerow([
        "id", "input", "output", "ground_truth", "tags", "created_at"
    ])
    
    # Data rows
    for sample in samples:
        input_text = sample.input.get("raw", "") if sample.input else ""
        
        output_text = ""
        if sample.output:
            output_text = sample.output.get("prediction", "") or sample.output.get("text", "") or str(sample.output)
        
        ground_truth_text = ""
        if sample.ground_truth:
            ground_truth_text = (
                sample.ground_truth.get("label", "") or 
                sample.ground_truth.get("expected_output", "") or 
                str(sample.ground_truth)
            )
        
        tags = ",".join(sample.sample_metadata.get("tags", [])) if sample.sample_metadata else ""
        
        writer.writerow([
            sample.id,
            input_text,
            output_text,
            ground_truth_text,
            tags,
            sample.created_at.isoformat() if sample.created_at else "",
        ])
    
    output.seek(0)
    
    filename = f"{ds.name.replace(' ', '_')}_{dataset_id[:8]}.csv"
    
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={
            "Content-Disposition": f"attachment; filename={filename}"
        }
    )
