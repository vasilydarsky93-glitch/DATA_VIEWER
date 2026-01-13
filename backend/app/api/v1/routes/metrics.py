"""Metrics API routes for evaluating model quality."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.dataset import Dataset
from app.models.sample import Sample
from app.services.metrics import (
    evaluate_dataset,
    DatasetQualityMetrics,
    ClassificationMetrics,
)
from app.core.logging import get_logger

logger = get_logger(__name__)

router = APIRouter(prefix="/metrics", tags=["metrics"])


@router.get("/datasets/{dataset_id}", response_model=DatasetQualityMetrics)
async def get_dataset_metrics(
    dataset_id: str,
    db: Session = Depends(get_db),
):
    """Get quality metrics for a dataset."""
    # Check dataset exists
    dataset = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found")
    
    # Get all samples
    samples = db.query(Sample).filter(Sample.dataset_id == dataset_id).all()
    
    # Convert to dicts
    sample_dicts = []
    for s in samples:
        sample_dicts.append({
            'id': s.id,
            'input': s.input,
            'output': s.output,
            'ground_truth': s.ground_truth,
            'sample_metadata': s.sample_metadata,
        })
    
    # Calculate metrics
    metrics = evaluate_dataset(sample_dicts)
    
    return metrics


@router.get("/datasets/{dataset_id}/compare")
async def compare_with_baseline(
    dataset_id: str,
    db: Session = Depends(get_db),
):
    """Compare current outputs with ground truth and show detailed results."""
    dataset = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found")
    
    samples = db.query(Sample).filter(Sample.dataset_id == dataset_id).all()
    
    # Detailed comparison
    comparisons = []
    correct = 0
    incorrect = 0
    missing_output = 0
    missing_ground_truth = 0
    
    for s in samples:
        if not s.ground_truth:
            missing_ground_truth += 1
            continue
        if not s.output:
            missing_output += 1
            continue
        
        # Normalize values
        gt = _normalize(s.ground_truth)
        out = _normalize(s.output)
        
        is_correct = gt.lower() == out.lower()
        if is_correct:
            correct += 1
        else:
            incorrect += 1
        
        comparisons.append({
            'sample_id': s.id,
            'input_preview': _get_preview(s.input),
            'ground_truth': gt,
            'output': out,
            'is_correct': is_correct,
        })
    
    return {
        'dataset_id': dataset_id,
        'dataset_name': dataset.name,
        'summary': {
            'total': len(samples),
            'evaluated': correct + incorrect,
            'correct': correct,
            'incorrect': incorrect,
            'accuracy': round(correct / (correct + incorrect), 4) if (correct + incorrect) > 0 else 0,
            'missing_output': missing_output,
            'missing_ground_truth': missing_ground_truth,
        },
        'comparisons': comparisons[:100],  # Limit to first 100
    }


def _normalize(value) -> str:
    """Normalize value to string."""
    if value is None:
        return ""
    if isinstance(value, dict):
        for key in ['label', 'class', 'category', 'prediction', 'text', 'raw', 'value', 'llm_generated']:
            if key in value:
                return str(value[key])
        if value:
            return str(list(value.values())[0])
        return ""
    return str(value)


def _get_preview(value, max_len: int = 100) -> str:
    """Get preview of value."""
    text = _normalize(value)
    if len(text) > max_len:
        return text[:max_len] + "..."
    return text
