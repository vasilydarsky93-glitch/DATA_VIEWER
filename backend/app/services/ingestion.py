"""Data ingestion service for importing datasets."""

import io
import uuid
from typing import TYPE_CHECKING

import pandas as pd
from fastapi import UploadFile
from sqlalchemy.orm import Session

from app.core.logging import get_logger
from app.core.settings import settings
from app.models.dataset import Dataset, DatasetTaskType
from app.models.import_job import ImportJob
from app.models.sample import Sample
from app.s3.client import upload_bytes

if TYPE_CHECKING:
    pass

logger = get_logger(__name__)


def _read_df(filename: str, data: bytes) -> pd.DataFrame:
    """Read data into a DataFrame based on file extension.
    
    Args:
        filename: Original filename to determine format
        data: Raw file bytes
        
    Returns:
        Parsed DataFrame
        
    Raises:
        ValueError: If file cannot be parsed
    """
    name = (filename or "").lower()
    
    try:
        if name.endswith(".csv"):
            return pd.read_csv(io.BytesIO(data), encoding='utf-8')
        if name.endswith((".xlsx", ".xls")):
            return pd.read_excel(io.BytesIO(data))
        # Default to CSV
        return pd.read_csv(io.BytesIO(data), encoding='utf-8')
    except Exception as e:
        logger.error("Failed to parse file", extra={"filename": filename, "error": str(e)})
        raise ValueError(f"Failed to parse file: {e}")


def ingest_file_to_dataset(
    db: Session,
    dataset: Dataset,
    job: ImportJob,
    upload: UploadFile,
    input_column: str | None,
    output_column: str | None,
    label_column: str | None,
) -> int:
    """Ingest uploaded file into dataset as samples.
    
    Args:
        db: Database session
        dataset: Target dataset
        job: Import job for tracking
        upload: Uploaded file
        input_column: Column name for input data
        output_column: Column name for output data (semantic/generative)
        label_column: Column name for labels (classification)
        
    Returns:
        Number of samples imported
        
    Raises:
        ValueError: If file is empty or has no valid rows
    """
    # Read file content
    data = upload.file.read()
    if not data:
        raise ValueError("Empty file")
    
    # Check file size
    if len(data) > settings.max_upload_bytes:
        raise ValueError(f"File exceeds maximum size of {settings.MAX_UPLOAD_SIZE_MB}MB")
    
    # Upload to S3 for backup
    s3_key = f"raw/{dataset.id}/{uuid.uuid4()}_{upload.filename or 'upload'}"
    try:
        upload_bytes(s3_key, data, content_type=upload.content_type or "application/octet-stream")
        job.s3_key = s3_key
        logger.info("Uploaded file to S3", extra={"s3_key": s3_key, "size": len(data)})
    except Exception as e:
        logger.error("Failed to upload to S3", extra={"error": str(e)})
        # Continue without S3 backup
    
    # Parse file
    df = _read_df(upload.filename or "", data)
    if df.empty:
        raise ValueError("File has no rows")
    
    job.rows_total = len(df)
    
    cols = list(df.columns)
    logger.info(
        "Parsing file",
        extra={"columns": cols, "rows": len(df), "dataset_id": dataset.id}
    )
    
    # Auto-detect columns if not specified
    if not input_column:
        input_column = cols[0]
    
    if dataset.task_type in (DatasetTaskType.semantic, DatasetTaskType.generative):
        if not output_column and len(cols) > 1:
            output_column = cols[1]
    
    if dataset.task_type == DatasetTaskType.classification:
        if not label_column and len(cols) > 1:
            label_column = cols[1]
    
    # Import rows as samples
    created = 0
    batch_size = 1000
    samples_batch = []
    
    for idx, row in df.iterrows():
        # Get input value
        inp = row.get(input_column) if input_column in df.columns else None
        if pd.isna(inp):
            continue
        
        sample = Sample(
            dataset_id=dataset.id,
            input={"raw": str(inp)},
            output=None,
            ground_truth=None,
            sample_metadata={
                "source_file": upload.filename,
                "row_index": int(idx),
            },
        )
        
        # Handle output/ground truth based on task type
        if dataset.task_type in (DatasetTaskType.semantic, DatasetTaskType.generative):
            if output_column and output_column in df.columns:
                out = row.get(output_column)
                if not pd.isna(out):
                    sample.ground_truth = {"expected_output": str(out)}
        
        if dataset.task_type == DatasetTaskType.classification:
            if label_column and label_column in df.columns:
                lbl = row.get(label_column)
                if not pd.isna(lbl):
                    sample.ground_truth = {"label": str(lbl)}
        
        samples_batch.append(sample)
        created += 1
        
        # Batch insert for performance
        if len(samples_batch) >= batch_size:
            db.add_all(samples_batch)
            db.flush()
            samples_batch = []
    
    # Insert remaining samples
    if samples_batch:
        db.add_all(samples_batch)
        db.flush()
    
    if created == 0:
        raise ValueError("No valid rows were imported")
    
    logger.info(
        "Import completed",
        extra={"dataset_id": dataset.id, "rows_imported": created}
    )
    
    return created
