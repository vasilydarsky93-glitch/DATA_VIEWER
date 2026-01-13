"""Tests for sample API endpoints."""

import pytest
from fastapi.testclient import TestClient


class TestGetSample:
    """Tests for GET /api/v1/samples/{sample_id}."""

    def test_get_sample_success(self, client: TestClient, sample_with_data):
        """Test getting a single sample."""
        response = client.get(f"/api/v1/samples/{sample_with_data.id}")
        assert response.status_code == 200
        data = response.json()
        assert data["id"] == sample_with_data.id
        assert data["input"] == {"raw": "test input"}
        assert data["ground_truth"] == {"label": "test"}

    def test_get_sample_not_found(self, client: TestClient):
        """Test getting a non-existent sample."""
        response = client.get("/api/v1/samples/nonexistent-id")
        assert response.status_code == 404


class TestDeleteSample:
    """Tests for DELETE /api/v1/samples/{sample_id}."""

    def test_delete_sample_success(self, client: TestClient, sample_with_data):
        """Test deleting a sample."""
        response = client.delete(f"/api/v1/samples/{sample_with_data.id}")
        assert response.status_code == 204

        # Verify deletion
        response = client.get(f"/api/v1/samples/{sample_with_data.id}")
        assert response.status_code == 404

    def test_delete_sample_not_found(self, client: TestClient):
        """Test deleting a non-existent sample."""
        response = client.delete("/api/v1/samples/nonexistent-id")
        assert response.status_code == 404
