"""Metrics service for evaluating model quality."""

from collections import Counter
from typing import Any
from pydantic import BaseModel

from app.core.logging import get_logger

logger = get_logger(__name__)


class ClassificationMetrics(BaseModel):
    """Classification metrics."""
    accuracy: float
    precision: float
    recall: float
    f1_score: float
    support: int  # Total samples evaluated
    
    # Per-class metrics
    per_class: dict[str, dict[str, float]] = {}
    
    # Confusion matrix
    confusion_matrix: dict[str, dict[str, int]] = {}
    
    # Labels
    labels: list[str] = []


class RegressionMetrics(BaseModel):
    """Regression/similarity metrics."""
    exact_match: float
    partial_match: float  # Contains expected
    average_similarity: float
    support: int


class DatasetQualityMetrics(BaseModel):
    """Overall dataset quality metrics."""
    total_samples: int
    with_ground_truth: int
    with_output: int
    evaluable: int  # Have both ground_truth and output
    
    # Coverage
    ground_truth_coverage: float
    output_coverage: float
    evaluation_coverage: float
    
    # Quality metrics (if evaluable > 0)
    classification: ClassificationMetrics | None = None
    text_similarity: RegressionMetrics | None = None


def normalize_value(value: Any) -> str:
    """Normalize a value to string for comparison."""
    if value is None:
        return ""
    
    if isinstance(value, dict):
        # Try common keys
        for key in ['label', 'class', 'category', 'prediction', 'text', 'raw', 'value']:
            if key in value:
                return str(value[key]).strip().lower()
        # Return first value
        if value:
            return str(list(value.values())[0]).strip().lower()
        return ""
    
    return str(value).strip().lower()


def calculate_text_similarity(text1: str, text2: str) -> float:
    """Calculate simple text similarity (Jaccard)."""
    if not text1 or not text2:
        return 0.0
    
    words1 = set(text1.lower().split())
    words2 = set(text2.lower().split())
    
    if not words1 or not words2:
        return 0.0
    
    intersection = len(words1 & words2)
    union = len(words1 | words2)
    
    return intersection / union if union > 0 else 0.0


def calculate_classification_metrics(
    predictions: list[str],
    ground_truths: list[str],
) -> ClassificationMetrics:
    """Calculate classification metrics."""
    if not predictions or not ground_truths:
        return ClassificationMetrics(
            accuracy=0.0,
            precision=0.0,
            recall=0.0,
            f1_score=0.0,
            support=0,
        )
    
    # Get all unique labels
    all_labels = sorted(set(predictions) | set(ground_truths))
    
    # Calculate confusion matrix
    confusion = {label: {l: 0 for l in all_labels} for label in all_labels}
    for pred, truth in zip(predictions, ground_truths):
        if truth in confusion and pred in confusion[truth]:
            confusion[truth][pred] += 1
    
    # Calculate per-class metrics
    per_class = {}
    total_tp = 0
    total_fp = 0
    total_fn = 0
    
    for label in all_labels:
        tp = confusion[label][label]  # True positives
        fp = sum(confusion[other][label] for other in all_labels if other != label)  # False positives
        fn = sum(confusion[label][other] for other in all_labels if other != label)  # False negatives
        
        precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = 2 * precision * recall / (precision + recall) if (precision + recall) > 0 else 0.0
        
        per_class[label] = {
            'precision': round(precision, 4),
            'recall': round(recall, 4),
            'f1_score': round(f1, 4),
            'support': tp + fn,
        }
        
        total_tp += tp
        total_fp += fp
        total_fn += fn
    
    # Calculate overall metrics (micro-average)
    accuracy = sum(1 for p, t in zip(predictions, ground_truths) if p == t) / len(predictions)
    precision = total_tp / (total_tp + total_fp) if (total_tp + total_fp) > 0 else 0.0
    recall = total_tp / (total_tp + total_fn) if (total_tp + total_fn) > 0 else 0.0
    f1 = 2 * precision * recall / (precision + recall) if (precision + recall) > 0 else 0.0
    
    return ClassificationMetrics(
        accuracy=round(accuracy, 4),
        precision=round(precision, 4),
        recall=round(recall, 4),
        f1_score=round(f1, 4),
        support=len(predictions),
        per_class=per_class,
        confusion_matrix=confusion,
        labels=all_labels,
    )


def calculate_text_metrics(
    predictions: list[str],
    ground_truths: list[str],
) -> RegressionMetrics:
    """Calculate text similarity metrics."""
    if not predictions or not ground_truths:
        return RegressionMetrics(
            exact_match=0.0,
            partial_match=0.0,
            average_similarity=0.0,
            support=0,
        )
    
    exact_matches = 0
    partial_matches = 0
    similarities = []
    
    for pred, truth in zip(predictions, ground_truths):
        pred_lower = pred.lower().strip()
        truth_lower = truth.lower().strip()
        
        if pred_lower == truth_lower:
            exact_matches += 1
            partial_matches += 1
            similarities.append(1.0)
        elif truth_lower in pred_lower or pred_lower in truth_lower:
            partial_matches += 1
            similarities.append(calculate_text_similarity(pred, truth))
        else:
            similarities.append(calculate_text_similarity(pred, truth))
    
    return RegressionMetrics(
        exact_match=round(exact_matches / len(predictions), 4),
        partial_match=round(partial_matches / len(predictions), 4),
        average_similarity=round(sum(similarities) / len(similarities), 4),
        support=len(predictions),
    )


def get_sample_prediction(sample: dict) -> str | None:
    """Extract prediction from sample - check tags first, then output."""
    # For classification, prefer tags over output
    metadata = sample.get('sample_metadata') or sample.get('metadata') or {}
    tags = metadata.get('tags', [])
    
    if tags and isinstance(tags, list) and len(tags) > 0:
        # Use first tag as prediction
        return str(tags[0]).strip().lower()
    
    # Fall back to output
    output = sample.get('output')
    if output:
        return normalize_value(output)
    
    return None


def evaluate_dataset(samples: list[dict]) -> DatasetQualityMetrics:
    """Evaluate dataset quality and calculate metrics."""
    total = len(samples)
    
    if total == 0:
        return DatasetQualityMetrics(
            total_samples=0,
            with_ground_truth=0,
            with_output=0,
            evaluable=0,
            ground_truth_coverage=0.0,
            output_coverage=0.0,
            evaluation_coverage=0.0,
        )
    
    # Count samples with data
    with_gt = sum(1 for s in samples if s.get('ground_truth'))
    
    # Count samples with output OR tags
    def has_prediction(s: dict) -> bool:
        if s.get('output'):
            return True
        metadata = s.get('sample_metadata') or s.get('metadata') or {}
        tags = metadata.get('tags', [])
        return bool(tags)
    
    with_out = sum(1 for s in samples if has_prediction(s))
    
    # Get evaluable samples (have both ground_truth AND prediction)
    evaluable_samples = [
        s for s in samples 
        if s.get('ground_truth') and has_prediction(s)
    ]
    evaluable = len(evaluable_samples)
    
    # Calculate coverage
    gt_coverage = with_gt / total
    out_coverage = with_out / total
    eval_coverage = evaluable / total
    
    result = DatasetQualityMetrics(
        total_samples=total,
        with_ground_truth=with_gt,
        with_output=with_out,
        evaluable=evaluable,
        ground_truth_coverage=round(gt_coverage, 4),
        output_coverage=round(out_coverage, 4),
        evaluation_coverage=round(eval_coverage, 4),
    )
    
    # Calculate quality metrics if we have evaluable samples
    if evaluable > 0:
        # Get predictions (tags first, then output)
        predictions = []
        ground_truths = []
        
        for s in evaluable_samples:
            pred = get_sample_prediction(s)
            gt = normalize_value(s['ground_truth'])
            if pred and gt:
                predictions.append(pred)
                ground_truths.append(gt)
        
        if predictions:
            # Determine if classification or text comparison
            # Heuristic: if most values are short (< 50 chars), treat as classification
            avg_len = sum(len(gt) for gt in ground_truths) / len(ground_truths)
            
            if avg_len < 50:
                # Classification metrics
                result.classification = calculate_classification_metrics(predictions, ground_truths)
            
            # Always calculate text metrics
            result.text_similarity = calculate_text_metrics(predictions, ground_truths)
    
    return result


def compare_models(
    samples: list[dict],
    model_outputs: dict[str, list[dict]],  # model_name -> list of {sample_id, output}
) -> dict[str, DatasetQualityMetrics]:
    """Compare multiple models on the same dataset."""
    results = {}
    
    # Create sample lookup
    sample_lookup = {s['id']: s for s in samples}
    
    for model_name, outputs in model_outputs.items():
        # Merge outputs with samples
        merged = []
        for out in outputs:
            sample_id = out.get('sample_id')
            if sample_id in sample_lookup:
                sample = sample_lookup[sample_id].copy()
                sample['output'] = out.get('output')
                merged.append(sample)
        
        # Evaluate
        results[model_name] = evaluate_dataset(merged)
    
    return results
