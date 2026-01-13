from fastapi import APIRouter
from app.api.v1.routes import datasets, samples, llm_agent, metrics, versions, ab_testing, auth, audit

router = APIRouter()
router.include_router(auth.router)
router.include_router(datasets.router, prefix="/datasets", tags=["datasets"])
router.include_router(samples.router, prefix="/samples", tags=["samples"])
router.include_router(llm_agent.router)
router.include_router(metrics.router)
router.include_router(versions.router)
router.include_router(ab_testing.router)
router.include_router(audit.router)
