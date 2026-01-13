from pydantic import BaseModel
from datetime import datetime
from app.models.dataset import DatasetTaskType

class DatasetOut(BaseModel):
    id: str
    name: str
    task_type: DatasetTaskType
    created_at: datetime
    class Config:
        from_attributes = True

class DatasetListOut(BaseModel):
    items: list[DatasetOut]
    count: int
