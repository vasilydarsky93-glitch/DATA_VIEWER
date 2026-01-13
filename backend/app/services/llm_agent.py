"""LLM Agent service for automatic sample processing."""

import json
import httpx
from typing import Literal
from pydantic import BaseModel

from app.core.settings import settings
from app.core.logging import get_logger

logger = get_logger(__name__)


class LLMConfig(BaseModel):
    """Configuration for LLM provider."""
    provider: Literal["openai", "anthropic", "ollama", "local", "mock"] = "mock"
    model: str = "gpt-4o-mini"
    api_key: str | None = None
    base_url: str | None = None  # For local LLMs (Ollama, vLLM, etc.)
    temperature: float = 0.3
    max_tokens: int = 1000


class FewShotExample(BaseModel):
    """Few-shot example for LLM."""
    input: str
    output: str | None = None
    tags: list[str] | None = None
    annotation: str | None = None


class ProcessingTask(BaseModel):
    """Task configuration for LLM processing."""
    task_type: Literal["tags", "output", "annotation", "all"]
    available_tags: list[str] = []
    custom_prompt: str | None = None


async def call_openai(
    messages: list[dict],
    config: LLMConfig,
) -> str:
    """Call OpenAI API."""
    async with httpx.AsyncClient(timeout=60.0) as client:
        response = await client.post(
            "https://api.openai.com/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {config.api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": config.model,
                "messages": messages,
                "temperature": config.temperature,
                "max_tokens": config.max_tokens,
            },
        )
        response.raise_for_status()
        data = response.json()
        return data["choices"][0]["message"]["content"]


async def call_anthropic(
    messages: list[dict],
    config: LLMConfig,
) -> str:
    """Call Anthropic API."""
    # Convert OpenAI format to Anthropic format
    system_msg = ""
    user_msgs = []
    for msg in messages:
        if msg["role"] == "system":
            system_msg = msg["content"]
        else:
            user_msgs.append(msg)
    
    async with httpx.AsyncClient(timeout=60.0) as client:
        response = await client.post(
            "https://api.anthropic.com/v1/messages",
            headers={
                "x-api-key": config.api_key,
                "Content-Type": "application/json",
                "anthropic-version": "2023-06-01",
            },
            json={
                "model": config.model,
                "max_tokens": config.max_tokens,
                "system": system_msg,
                "messages": user_msgs,
            },
        )
        response.raise_for_status()
        data = response.json()
        return data["content"][0]["text"]


async def call_ollama(
    messages: list[dict],
    config: LLMConfig,
) -> str:
    """Call Ollama API (OpenAI-compatible)."""
    base_url = config.base_url or "http://localhost:11434"
    
    async with httpx.AsyncClient(timeout=120.0) as client:
        response = await client.post(
            f"{base_url}/v1/chat/completions",
            headers={"Content-Type": "application/json"},
            json={
                "model": config.model,
                "messages": messages,
                "temperature": config.temperature,
                "max_tokens": config.max_tokens,
                "stream": False,
            },
        )
        response.raise_for_status()
        data = response.json()
        return data["choices"][0]["message"]["content"]


async def call_local_llm(
    messages: list[dict],
    config: LLMConfig,
) -> str:
    """Call local LLM with OpenAI-compatible API (vLLM, llama.cpp, TGI, etc.)."""
    if not config.base_url:
        raise ValueError("base_url is required for local LLM provider")
    
    headers = {"Content-Type": "application/json"}
    if config.api_key:
        headers["Authorization"] = f"Bearer {config.api_key}"
    
    async with httpx.AsyncClient(timeout=180.0) as client:
        response = await client.post(
            f"{config.base_url}/v1/chat/completions",
            headers=headers,
            json={
                "model": config.model,
                "messages": messages,
                "temperature": config.temperature,
                "max_tokens": config.max_tokens,
                "stream": False,
            },
        )
        response.raise_for_status()
        data = response.json()
        return data["choices"][0]["message"]["content"]


def mock_llm_response(
    sample_input: str,
    task: ProcessingTask,
    examples: list[FewShotExample],
) -> dict:
    """Mock LLM response for testing without API key."""
    result = {}
    
    # Generate mock tags based on keywords
    if task.task_type in ["tags", "all"]:
        tags = []
        input_lower = sample_input.lower()
        
        if task.available_tags:
            # Use available tags
            for tag in task.available_tags:
                if tag.lower() in input_lower or any(tag.lower() in ex.input.lower() for ex in examples if ex.tags and tag in ex.tags):
                    tags.append(tag)
        else:
            # Generate tags from keywords
            keywords = ["python", "javascript", "api", "database", "frontend", "backend", "ai", "ml", "error", "bug", "feature"]
            for kw in keywords:
                if kw in input_lower:
                    tags.append(kw)
        
        if not tags:
            tags = ["needs-review"]
        result["tags"] = tags[:3]  # Max 3 tags
    
    # Generate mock output
    if task.task_type in ["output", "all"]:
        # Use examples to generate similar output
        if examples and examples[0].output:
            result["output"] = f"[Auto-generated] Based on the input, this appears to be related to: {sample_input[:50]}..."
        else:
            result["output"] = f"Processed: {sample_input[:100]}..."
    
    # Generate mock annotation
    if task.task_type in ["annotation", "all"]:
        result["annotation"] = f"Auto-annotated by LLM agent. Input length: {len(sample_input)} chars."
    
    return result


def build_prompt(
    sample_input: str,
    task: ProcessingTask,
    examples: list[FewShotExample],
) -> list[dict]:
    """Build prompt for LLM with few-shot examples."""
    
    system_prompt = """You are an AI assistant that helps process and annotate data samples.
Your task is to analyze the input and provide structured output in JSON format.

Rules:
- Be consistent with the provided examples
- Only use tags from the available list if provided
- Keep annotations concise and informative
- Output should be relevant to the input
"""
    
    if task.custom_prompt:
        system_prompt += f"\n\nAdditional instructions: {task.custom_prompt}"
    
    # Build task-specific instructions
    output_format = {}
    if task.task_type in ["tags", "all"]:
        if task.available_tags:
            system_prompt += f"\n\nAvailable tags: {', '.join(task.available_tags)}"
        output_format["tags"] = ["tag1", "tag2"]
    
    if task.task_type in ["output", "all"]:
        output_format["output"] = "your prediction or response"
    
    if task.task_type in ["annotation", "all"]:
        output_format["annotation"] = "brief annotation about this sample"
    
    system_prompt += f"\n\nRespond ONLY with valid JSON in this format:\n{json.dumps(output_format, indent=2)}"
    
    messages = [{"role": "system", "content": system_prompt}]
    
    # Add few-shot examples
    for ex in examples:
        example_output = {}
        if ex.tags and task.task_type in ["tags", "all"]:
            example_output["tags"] = ex.tags
        if ex.output and task.task_type in ["output", "all"]:
            example_output["output"] = ex.output
        if ex.annotation and task.task_type in ["annotation", "all"]:
            example_output["annotation"] = ex.annotation
        
        if example_output:
            messages.append({"role": "user", "content": f"Input: {ex.input}"})
            messages.append({"role": "assistant", "content": json.dumps(example_output)})
    
    # Add the actual sample
    messages.append({"role": "user", "content": f"Input: {sample_input}"})
    
    return messages


async def process_sample(
    sample_input: str,
    task: ProcessingTask,
    examples: list[FewShotExample],
    config: LLMConfig,
) -> dict:
    """Process a single sample using LLM.
    
    Returns:
        Dict with keys: tags, output, annotation (depending on task_type)
    """
    logger.info(
        "Processing sample with LLM",
        extra={
            "provider": config.provider,
            "task_type": task.task_type,
            "num_examples": len(examples),
        }
    )
    
    # Use API key from env if not provided
    if not config.api_key:
        if config.provider == "openai" and settings.OPENAI_API_KEY:
            config.api_key = settings.OPENAI_API_KEY
        elif config.provider == "anthropic" and settings.ANTHROPIC_API_KEY:
            config.api_key = settings.ANTHROPIC_API_KEY
    
    # Use mock for testing
    if config.provider == "mock" or not config.api_key:
        return mock_llm_response(sample_input, task, examples)
    
    # Build prompt
    messages = build_prompt(sample_input, task, examples)
    
    try:
        # Call LLM
        if config.provider == "openai":
            response = await call_openai(messages, config)
        elif config.provider == "anthropic":
            response = await call_anthropic(messages, config)
        elif config.provider == "ollama":
            response = await call_ollama(messages, config)
        elif config.provider == "local":
            response = await call_local_llm(messages, config)
        else:
            return mock_llm_response(sample_input, task, examples)
        
        # Parse JSON response
        try:
            # Try to extract JSON from response
            if "```json" in response:
                response = response.split("```json")[1].split("```")[0]
            elif "```" in response:
                response = response.split("```")[1].split("```")[0]
            
            result = json.loads(response.strip())
            
            # Validate tags
            if "tags" in result and task.available_tags:
                result["tags"] = [t for t in result["tags"] if t in task.available_tags]
            
            return result
            
        except json.JSONDecodeError:
            logger.warning("Failed to parse LLM response as JSON", extra={"response": response})
            return mock_llm_response(sample_input, task, examples)
            
    except Exception as e:
        logger.error("LLM API call failed", extra={"error": str(e)})
        raise


async def process_batch(
    samples: list[dict],
    task: ProcessingTask,
    examples: list[FewShotExample],
    config: LLMConfig,
) -> list[dict]:
    """Process multiple samples.
    
    Returns:
        List of dicts with sample_id and processing results
    """
    results = []
    
    for sample in samples:
        try:
            sample_input = sample.get("input", {}).get("raw", "")
            result = await process_sample(sample_input, task, examples, config)
            results.append({
                "sample_id": sample["id"],
                "success": True,
                **result,
            })
        except Exception as e:
            results.append({
                "sample_id": sample["id"],
                "success": False,
                "error": str(e),
            })
    
    return results
