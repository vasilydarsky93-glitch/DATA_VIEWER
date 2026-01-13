"""A/B Testing API routes for comparing LLM models."""

from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.dataset import Dataset
from app.models.sample import Sample
from app.models.version import ABTestRun
from app.services.llm_agent import (
    LLMConfig,
    ProcessingTask,
    FewShotExample,
    process_sample,
)
from app.services.metrics import evaluate_dataset, normalize_value
from app.core.logging import get_logger

logger = get_logger(__name__)

router = APIRouter(prefix="/ab-tests", tags=["ab-testing"])


class ModelConfig(BaseModel):
    """Configuration for a model in A/B test."""
    name: str  # Display name
    provider: str  # openai, anthropic, ollama, local
    model: str
    api_key: str | None = None
    base_url: str | None = None
    temperature: float = 0.3


class CreateABTestRequest(BaseModel):
    """Request to create an A/B test."""
    name: str
    description: str | None = None
    dataset_id: str
    models: list[ModelConfig]
    task_type: str = "all"  # tags, output, annotation, all
    sample_limit: int | None = 20  # Limit samples for testing
    example_sample_ids: list[str] = []  # Few-shot examples
    custom_prompt: str | None = None
    available_tags: list[str] = []


class ABTestResponse(BaseModel):
    """A/B test response."""
    id: str
    name: str
    status: str
    dataset_id: str
    models: list[str]
    created_at: datetime


@router.get("")
async def list_ab_tests(
    dataset_id: str | None = None,
    db: Session = Depends(get_db),
):
    """List all A/B tests."""
    query = db.query(ABTestRun)
    if dataset_id:
        query = query.filter(ABTestRun.dataset_id == dataset_id)
    
    tests = query.order_by(ABTestRun.created_at.desc()).limit(50).all()
    
    return {
        'tests': [
            {
                'id': t.id,
                'name': t.name,
                'description': t.description,
                'dataset_id': t.dataset_id,
                'status': t.status,
                'task_type': t.task_type,
                'models': [m['name'] for m in (t.models_config or [])],
                'winner': t.winner,
                'created_at': t.created_at,
                'completed_at': t.completed_at,
            }
            for t in tests
        ],
    }


@router.post("")
async def create_ab_test(
    request: CreateABTestRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    """Create and start an A/B test."""
    # Validate dataset
    dataset = db.query(Dataset).filter(Dataset.id == request.dataset_id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found")
    
    if len(request.models) < 2:
        raise HTTPException(status_code=400, detail="Need at least 2 models for A/B test")
    
    # Create test run
    test = ABTestRun(
        name=request.name,
        description=request.description,
        dataset_id=request.dataset_id,
        task_type=request.task_type,
        sample_limit=request.sample_limit,
        models_config=[m.model_dump() for m in request.models],
        status="pending",
    )
    
    db.add(test)
    db.commit()
    db.refresh(test)
    
    # Run test in background
    background_tasks.add_task(
        run_ab_test,
        test_id=test.id,
        request=request,
    )
    
    return {
        'id': test.id,
        'name': test.name,
        'status': 'started',
        'message': 'A/B тест запущен в фоновом режиме',
    }


async def run_ab_test(test_id: str, request: CreateABTestRequest):
    """Run A/B test in background."""
    from app.db.session import SessionLocal
    
    db = SessionLocal()
    try:
        test = db.query(ABTestRun).filter(ABTestRun.id == test_id).first()
        if not test:
            return
        
        test.status = "running"
        test.started_at = datetime.now(timezone.utc)
        db.commit()
        
        # Get samples
        query = db.query(Sample).filter(Sample.dataset_id == request.dataset_id)
        
        # Exclude example samples
        if request.example_sample_ids:
            query = query.filter(~Sample.id.in_(request.example_sample_ids))
        
        if request.sample_limit:
            query = query.limit(request.sample_limit)
        
        samples = query.all()
        
        # Build few-shot examples
        examples = []
        if request.example_sample_ids:
            for ex_id in request.example_sample_ids:
                ex_sample = db.query(Sample).filter(Sample.id == ex_id).first()
                if ex_sample:
                    ex_input = ""
                    if ex_sample.input:
                        if isinstance(ex_sample.input, dict):
                            ex_input = ex_sample.input.get("raw", str(ex_sample.input))
                        else:
                            ex_input = str(ex_sample.input)
                    
                    ex_output = None
                    if ex_sample.output:
                        ex_output = normalize_value(ex_sample.output)
                    
                    ex_tags = None
                    ex_annotation = None
                    if ex_sample.sample_metadata:
                        ex_tags = ex_sample.sample_metadata.get("tags")
                        ex_annotation = ex_sample.sample_metadata.get("annotation")
                    
                    examples.append(FewShotExample(
                        input=ex_input,
                        output=ex_output,
                        tags=ex_tags,
                        annotation=ex_annotation,
                    ))
        
        # Create task
        task = ProcessingTask(
            task_type=request.task_type,
            available_tags=request.available_tags,
            custom_prompt=request.custom_prompt,
        )
        
        # Run each model
        results = {}
        
        for model_config in request.models:
            model_name = model_config.name
            config = LLMConfig(
                provider=model_config.provider,
                model=model_config.model,
                api_key=model_config.api_key,
                base_url=model_config.base_url,
                temperature=model_config.temperature,
            )
            
            model_results = []
            successful = 0
            failed = 0
            total_time = 0
            
            for sample in samples:
                sample_input = ""
                if sample.input:
                    if isinstance(sample.input, dict):
                        sample_input = sample.input.get("raw", str(sample.input))
                    else:
                        sample_input = str(sample.input)
                
                try:
                    import time
                    start = time.time()
                    
                    result = await process_sample(
                        sample_input=sample_input,
                        task=task,
                        examples=examples,
                        config=config,
                    )
                    
                    elapsed = time.time() - start
                    total_time += elapsed
                    
                    model_results.append({
                        'sample_id': sample.id,
                        'ground_truth': sample.ground_truth,
                        'output': result.get('output'),
                        'tags': result.get('tags'),
                        'annotation': result.get('annotation'),
                        'success': True,
                        'time': round(elapsed, 3),
                    })
                    successful += 1
                    
                except Exception as e:
                    model_results.append({
                        'sample_id': sample.id,
                        'success': False,
                        'error': str(e),
                    })
                    failed += 1
            
            # Evaluate results
            eval_samples = [
                {
                    'id': r['sample_id'],
                    'output': r.get('output'),
                    'ground_truth': r.get('ground_truth'),
                }
                for r in model_results if r.get('success')
            ]
            
            metrics = evaluate_dataset(eval_samples)
            
            results[model_name] = {
                'successful': successful,
                'failed': failed,
                'total_time': round(total_time, 2),
                'avg_time': round(total_time / len(samples), 3) if samples else 0,
                'metrics': {
                    'accuracy': metrics.classification.accuracy if metrics.classification else None,
                    'f1_score': metrics.classification.f1_score if metrics.classification else None,
                    'exact_match': metrics.text_similarity.exact_match if metrics.text_similarity else None,
                },
                'samples': model_results[:20],  # Store first 20 for review
            }
        
        # Determine winner
        winner = None
        best_score = -1
        
        for model_name, model_result in results.items():
            score = 0
            m = model_result['metrics']
            if m.get('accuracy'):
                score = m['accuracy']
            elif m.get('exact_match'):
                score = m['exact_match']
            
            if score > best_score:
                best_score = score
                winner = model_name
        
        # Update test
        test.status = "completed"
        test.completed_at = datetime.now(timezone.utc)
        test.results = results
        test.winner = winner
        db.commit()
        
    except Exception as e:
        logger.error(f"A/B test failed: {e}")
        test = db.query(ABTestRun).filter(ABTestRun.id == test_id).first()
        if test:
            test.status = "failed"
            test.results = {'error': str(e)}
            db.commit()
    finally:
        db.close()


@router.get("/{test_id}")
async def get_ab_test(
    test_id: str,
    db: Session = Depends(get_db),
):
    """Get A/B test details and results."""
    test = db.query(ABTestRun).filter(ABTestRun.id == test_id).first()
    if not test:
        raise HTTPException(status_code=404, detail="A/B test not found")
    
    return {
        'id': test.id,
        'name': test.name,
        'description': test.description,
        'dataset_id': test.dataset_id,
        'task_type': test.task_type,
        'sample_limit': test.sample_limit,
        'models': [m['name'] for m in (test.models_config or [])],
        'status': test.status,
        'winner': test.winner,
        'results': test.results,
        'created_at': test.created_at,
        'started_at': test.started_at,
        'completed_at': test.completed_at,
    }


@router.delete("/{test_id}")
async def delete_ab_test(
    test_id: str,
    db: Session = Depends(get_db),
):
    """Delete an A/B test."""
    test = db.query(ABTestRun).filter(ABTestRun.id == test_id).first()
    if not test:
        raise HTTPException(status_code=404, detail="A/B test not found")
    
    db.delete(test)
    db.commit()
    
    return {'message': 'A/B тест удалён'}
