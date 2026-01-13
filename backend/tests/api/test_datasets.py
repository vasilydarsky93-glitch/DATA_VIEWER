"""Tests for dataset API endpoints."""

import io
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.dataset import Dataset, DatasetTaskType


class TestListDatasets:
    """Tests for GET /api/v1/datasets."""

    def test_list_datasets_empty(self, client: TestClient):
        """Test listing datasets when none exist."""
        response = client.get("/api/v1/datasets")
        assert response.status_code == 200
        data = response.json()
        assert data["items"] == []
        assert data["count"] == 0

    def test_list_datasets_with_data(self, client: TestClient, sample_dataset: Dataset):
        """Test listing datasets with existing data."""
        response = client.get("/api/v1/datasets")
        assert response.status_code == 200
        data = response.json()
        assert len(data["items"]) == 1
        assert data["count"] == 1
        assert data["items"][0]["name"] == "Test Dataset"

    def test_list_datasets_pagination(self, client: TestClient, db: Session):
        """Test dataset pagination."""
        # Create multiple datasets
        for i in range(5):
            ds = Dataset(name=f"Dataset {i}", task_type=DatasetTaskType.classification)
            db.add(ds)
        db.commit()

        # Test limit
        response = client.get("/api/v1/datasets?limit=2")
        assert response.status_code == 200
        data = response.json()
        assert len(data["items"]) == 2
        assert data["count"] == 5

        # Test offset
        response = client.get("/api/v1/datasets?limit=2&offset=2")
        assert response.status_code == 200
        data = response.json()
        assert len(data["items"]) == 2


class TestGetDataset:
    """Tests for GET /api/v1/datasets/{dataset_id}."""

    def test_get_dataset_success(self, client: TestClient, sample_dataset: Dataset):
        """Test getting a single dataset."""
        response = client.get(f"/api/v1/datasets/{sample_dataset.id}")
        assert response.status_code == 200
        data = response.json()
        assert data["id"] == sample_dataset.id
        assert data["name"] == "Test Dataset"

    def test_get_dataset_not_found(self, client: TestClient):
        """Test getting a non-existent dataset."""
        response = client.get("/api/v1/datasets/nonexistent-id")
        assert response.status_code == 404


class TestDeleteDataset:
    """Tests for DELETE /api/v1/datasets/{dataset_id}."""

    def test_delete_dataset_success(self, client: TestClient, sample_dataset: Dataset):
        """Test deleting a dataset."""
        response = client.delete(f"/api/v1/datasets/{sample_dataset.id}")
        assert response.status_code == 204

        # Verify deletion
        response = client.get(f"/api/v1/datasets/{sample_dataset.id}")
        assert response.status_code == 404

    def test_delete_dataset_not_found(self, client: TestClient):
        """Test deleting a non-existent dataset."""
        response = client.delete("/api/v1/datasets/nonexistent-id")
        assert response.status_code == 404


class TestImportDataset:
    """Tests for POST /api/v1/datasets/import."""

    def test_import_csv_success(self, client: TestClient, sample_csv_content: bytes):
        """Test importing a CSV file."""
        files = {"file": ("test.csv", io.BytesIO(sample_csv_content), "text/csv")}
        data = {"name": "Imported Dataset", "task_type": "classification"}
        
        response = client.post("/api/v1/datasets/import", files=files, data=data)
        assert response.status_code == 200
        result = response.json()
        assert result["name"] == "Imported Dataset"
        assert result["task_type"] == "classification"

    def test_import_invalid_file_type(self, client: TestClient):
        """Test importing an invalid file type."""
        files = {"file": ("test.txt", io.BytesIO(b"invalid"), "text/plain")}
        data = {"name": "Test", "task_type": "classification"}
        
        response = client.post("/api/v1/datasets/import", files=files, data=data)
        assert response.status_code == 400
        assert "Invalid file type" in response.json()["detail"]

    def test_import_empty_file(self, client: TestClient):
        """Test importing an empty file."""
        files = {"file": ("test.csv", io.BytesIO(b""), "text/csv")}
        data = {"name": "Test", "task_type": "classification"}
        
        response = client.post("/api/v1/datasets/import", files=files, data=data)
        assert response.status_code == 400


class TestDatasetSamples:
    """Tests for GET /api/v1/datasets/{dataset_id}/samples."""

    def test_list_samples_empty(self, client: TestClient, sample_dataset: Dataset):
        """Test listing samples for a dataset with no samples."""
        response = client.get(f"/api/v1/datasets/{sample_dataset.id}/samples")
        assert response.status_code == 200
        data = response.json()
        assert data["items"] == []
        assert data["count"] == 0

    def test_list_samples_with_data(self, client: TestClient, sample_with_data):
        """Test listing samples with existing data."""
        response = client.get(f"/api/v1/datasets/{sample_with_data.dataset_id}/samples")
        assert response.status_code == 200
        data = response.json()
        assert len(data["items"]) == 1
        assert data["items"][0]["id"] == sample_with_data.id

    def test_list_samples_dataset_not_found(self, client: TestClient):
        """Test listing samples for a non-existent dataset."""
        response = client.get("/api/v1/datasets/nonexistent-id/samples")
        assert response.status_code == 404
