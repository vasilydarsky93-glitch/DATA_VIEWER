from app.worker.celery_app import celery_app

@celery_app.task
def noop():
    return {"ok": True}
