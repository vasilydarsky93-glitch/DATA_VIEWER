"""LLM Agent API routes for automatic sample processing."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.db.session import get_db
from app.models.sample import Sample
from app.models.dataset import Dataset
from app.services.llm_agent import (
    LLMConfig,
    FewShotExample,
    ProcessingTask,
    process_sample,
    process_batch,
)
from app.core.logging import get_logger

logger = get_logger(__name__)

router = APIRouter(prefix="/llm-agent", tags=["llm-agent"])


class ProcessSampleRequest(BaseModel):
    """Request to process a single sample."""
    sample_id: str
    task: ProcessingTask
    examples: list[FewShotExample] = []
    config: LLMConfig = LLMConfig()
    apply_results: bool = False  # Auto-apply results to sample


class ProcessDatasetRequest(BaseModel):
    """Request to process all samples in a dataset."""
    dataset_id: str
    task: ProcessingTask
    example_sample_ids: list[str] = []  # Use existing samples as examples
    manual_examples: list[FewShotExample] = []
    config: LLMConfig = LLMConfig()
    apply_results: bool = False
    limit: int | None = None  # Limit number of samples to process


class ProcessSampleResponse(BaseModel):
    """Response from processing a sample."""
    sample_id: str
    success: bool
    tags: list[str] | None = None
    output: str | None = None
    annotation: str | None = None
    error: str | None = None
    applied: bool = False


class ProcessDatasetResponse(BaseModel):
    """Response from processing a dataset."""
    dataset_id: str
    total_samples: int
    processed: int
    successful: int
    failed: int
    results: list[ProcessSampleResponse]


@router.post("/process-sample", response_model=ProcessSampleResponse)
async def process_single_sample(
    request: ProcessSampleRequest,
    db: Session = Depends(get_db),
):
    """Process a single sample with LLM agent."""
    # Get sample
    sample = db.query(Sample).filter(Sample.id == request.sample_id).first()
    if not sample:
        raise HTTPException(status_code=404, detail="Sample not found")
    
    # Get sample input
    sample_input = ""
    if sample.input:
        if isinstance(sample.input, dict):
            sample_input = sample.input.get("raw", str(sample.input))
        else:
            sample_input = str(sample.input)
    
    try:
        result = await process_sample(
            sample_input=sample_input,
            task=request.task,
            examples=request.examples,
            config=request.config,
        )
        
        applied = False
        if request.apply_results:
            # Apply results to sample
            if "tags" in result and result["tags"]:
                current_meta = sample.sample_metadata or {}
                current_meta["tags"] = result["tags"]
                sample.sample_metadata = current_meta
                flag_modified(sample, 'sample_metadata')
            
            if "output" in result and result["output"]:
                current_output = sample.output or {}
                current_output["llm_generated"] = result["output"]
                sample.output = current_output
                flag_modified(sample, 'output')
            
            if "annotation" in result and result["annotation"]:
                current_meta = sample.sample_metadata or {}
                current_meta["annotation"] = result["annotation"]
                sample.sample_metadata = current_meta
                flag_modified(sample, 'sample_metadata')
            
            db.commit()
            applied = True
        
        return ProcessSampleResponse(
            sample_id=sample.id,
            success=True,
            tags=result.get("tags"),
            output=result.get("output"),
            annotation=result.get("annotation"),
            applied=applied,
        )
        
    except Exception as e:
        logger.error("Failed to process sample", extra={"sample_id": sample.id, "error": str(e)})
        return ProcessSampleResponse(
            sample_id=sample.id,
            success=False,
            error=str(e),
        )


@router.post("/process-dataset", response_model=ProcessDatasetResponse)
async def process_dataset_samples(
    request: ProcessDatasetRequest,
    db: Session = Depends(get_db),
):
    """Process all samples in a dataset with LLM agent."""
    # Get dataset
    dataset = db.query(Dataset).filter(Dataset.id == request.dataset_id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found")
    
    # Build examples from existing samples
    examples = list(request.manual_examples)
    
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
                    if isinstance(ex_sample.output, dict):
                        ex_output = ex_sample.output.get("raw", str(ex_sample.output))
                    else:
                        ex_output = str(ex_sample.output)
                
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
    
    # Get samples to process
    query = db.query(Sample).filter(Sample.dataset_id == request.dataset_id)
    
    # Exclude example samples from processing
    if request.example_sample_ids:
        query = query.filter(~Sample.id.in_(request.example_sample_ids))
    
    if request.limit:
        query = query.limit(request.limit)
    
    samples = query.all()
    
    # Process samples
    results = []
    successful = 0
    failed = 0
    
    for sample in samples:
        sample_input = ""
        if sample.input:
            if isinstance(sample.input, dict):
                sample_input = sample.input.get("raw", str(sample.input))
            else:
                sample_input = str(sample.input)
        
        try:
            result = await process_sample(
                sample_input=sample_input,
                task=request.task,
                examples=examples,
                config=request.config,
            )
            
            applied = False
            if request.apply_results:
                if "tags" in result and result["tags"]:
                    current_meta = sample.sample_metadata or {}
                    current_meta["tags"] = result["tags"]
                    sample.sample_metadata = current_meta
                    flag_modified(sample, 'sample_metadata')
                
                if "output" in result and result["output"]:
                    current_output = sample.output or {}
                    current_output["llm_generated"] = result["output"]
                    sample.output = current_output
                    flag_modified(sample, 'output')
                
                if "annotation" in result and result["annotation"]:
                    current_meta = sample.sample_metadata or {}
                    current_meta["annotation"] = result["annotation"]
                    sample.sample_metadata = current_meta
                    flag_modified(sample, 'sample_metadata')
                
                applied = True
            
            results.append(ProcessSampleResponse(
                sample_id=sample.id,
                success=True,
                tags=result.get("tags"),
                output=result.get("output"),
                annotation=result.get("annotation"),
                applied=applied,
            ))
            successful += 1
            
        except Exception as e:
            results.append(ProcessSampleResponse(
                sample_id=sample.id,
                success=False,
                error=str(e),
            ))
            failed += 1
    
    # Commit all changes
    if request.apply_results:
        db.commit()
    
    return ProcessDatasetResponse(
        dataset_id=request.dataset_id,
        total_samples=len(samples),
        processed=len(results),
        successful=successful,
        failed=failed,
        results=results,
    )


@router.get("/available-tags/{dataset_id}")
async def get_available_tags(
    dataset_id: str,
    db: Session = Depends(get_db),
):
    """Get all unique tags used in a dataset."""
    samples = db.query(Sample).filter(Sample.dataset_id == dataset_id).all()
    
    tags = set()
    for sample in samples:
        if sample.sample_metadata and "tags" in sample.sample_metadata:
            sample_tags = sample.sample_metadata.get("tags", [])
            if isinstance(sample_tags, list):
                tags.update(sample_tags)
    
    return {"tags": sorted(list(tags))}
