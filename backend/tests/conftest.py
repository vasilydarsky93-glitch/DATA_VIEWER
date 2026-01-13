"""Pytest fixtures for testing."""

import os
from typing import Generator

# Set test environment BEFORE any app imports
os.environ["APP_ENV"] = "dev"
os.environ["DATABASE_URL"] = "sqlite:///:memory:"
os.environ["SECRET_KEY"] = "test-secret-key-for-testing-only-32-chars"
os.environ["CORS_ALLOW_ORIGINS"] = "http://localhost:5173"

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, Session
from sqlalchemy.pool import StaticPool

from app.db.base import Base


# Create isolated test database engine (separate from app's engine)
TEST_DATABASE_URL = "sqlite:///:memory:"

test_engine = create_engine(
    TEST_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


@pytest.fixture(scope="function")
def db() -> Generator[Session, None, None]:
    """Create a fresh database for each test."""
    # Create all tables
    Base.metadata.create_all(bind=test_engine)
    
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        # Drop all tables after test
        Base.metadata.drop_all(bind=test_engine)


@pytest.fixture(scope="function")
def client(db: Session) -> Generator:
    """Create a test client with database override."""
    from fastapi.testclient import TestClient
    from app.db.session import get_db
    from app.main import app
    
    def override_get_db():
        try:
            yield db
        finally:
            pass
    
    app.dependency_overrides[get_db] = override_get_db
    
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client
    
    app.dependency_overrides.clear()


@pytest.fixture
def sample_csv_content() -> bytes:
    """Sample CSV content for testing file imports."""
    return b"input,output,label\nhello,world,greeting\nfoo,bar,test\n"


@pytest.fixture
def sample_dataset(db: Session):
    """Create a sample dataset for testing."""
    from app.models.dataset import Dataset, DatasetTaskType
    
    dataset = Dataset(
        name="Test Dataset",
        task_type=DatasetTaskType.classification,
    )
    db.add(dataset)
    db.commit()
    db.refresh(dataset)
    return dataset


@pytest.fixture
def sample_with_data(db: Session, sample_dataset):
    """Create a sample with data for testing."""
    from app.models.sample import Sample
    
    sample = Sample(
        dataset_id=sample_dataset.id,
        input={"raw": "test input"},
        ground_truth={"label": "test"},
        sample_metadata={"source": "test"},
    )
    db.add(sample)
    db.commit()
    db.refresh(sample)
    return sample
