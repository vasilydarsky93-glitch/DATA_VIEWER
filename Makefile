# AI Data Viewer - Makefile
# ============================================================================

.PHONY: help dev up down logs test test-local lint format migrate prod prod-up prod-down clean

# Default target
help:
	@echo "AI Data Viewer - Available Commands"
	@echo "===================================="
	@echo ""
	@echo "Development:"
	@echo "  make dev          - Start development environment"
	@echo "  make up           - Start all services (docker compose)"
	@echo "  make down         - Stop all services and remove volumes"
	@echo "  make logs         - Tail logs from all services"
	@echo "  make restart      - Restart all services"
	@echo ""
	@echo "Testing:"
	@echo "  make test         - Run tests in Docker"
	@echo "  make test-local   - Run tests locally (requires venv)"
	@echo "  make test-cov     - Run tests with coverage report"
	@echo ""
	@echo "Code Quality:"
	@echo "  make lint         - Run linters (ruff, mypy)"
	@echo "  make format       - Format code with ruff"
	@echo ""
	@echo "Database:"
	@echo "  make migrate      - Run database migrations"
	@echo "  make migrate-new  - Create new migration (NAME=description)"
	@echo ""
	@echo "Production:"
	@echo "  make prod         - Build production images"
	@echo "  make prod-up      - Start production environment"
	@echo "  make prod-down    - Stop production environment"
	@echo ""
	@echo "Cleanup:"
	@echo "  make clean        - Remove all containers, volumes, images"

# ============================================================================
# Development
# ============================================================================

dev: up
	@echo "Development environment started!"
	@echo "Backend: http://localhost:8000/docs"
	@echo "Frontend: http://localhost:5173"
	@echo "MinIO Console: http://localhost:9001"

up:
	docker compose up -d --build

down:
	docker compose down -v

logs:
	docker compose logs -f --tail=200

restart:
	docker compose restart

# ============================================================================
# Testing
# ============================================================================

test:
	docker compose -f docker-compose.test.yml up -d postgres-test redis-test
	@echo "Waiting for test services..."
	@sleep 5
	docker compose -f docker-compose.test.yml run --rm \
		-e DATABASE_URL=postgresql+psycopg://test:test@postgres-test:5432/aidv_test \
		-e REDIS_URL=redis://redis-test:6379/0 \
		-e APP_ENV=dev \
		-e SECRET_KEY=test-secret-key-for-testing-only-32-chars \
		backend-test pytest -v
	docker compose -f docker-compose.test.yml down

test-local:
	cd backend && pytest -v

test-cov:
	cd backend && pytest --cov=app --cov-report=html --cov-report=term-missing

# ============================================================================
# Code Quality
# ============================================================================

lint:
	cd backend && ruff check .
	cd backend && mypy app --ignore-missing-imports

format:
	cd backend && ruff check --fix .
	cd backend && ruff format .

# ============================================================================
# Database Migrations
# ============================================================================

migrate:
	docker compose exec backend alembic upgrade head

migrate-new:
	@if [ -z "$(NAME)" ]; then \
		echo "Error: NAME is required. Usage: make migrate-new NAME=description"; \
		exit 1; \
	fi
	docker compose exec backend alembic revision --autogenerate -m "$(NAME)"

migrate-down:
	docker compose exec backend alembic downgrade -1

# ============================================================================
# Production
# ============================================================================

prod:
	docker compose -f docker-compose.prod.yml build

prod-up:
	docker compose -f docker-compose.prod.yml up -d

prod-down:
	docker compose -f docker-compose.prod.yml down

prod-logs:
	docker compose -f docker-compose.prod.yml logs -f --tail=200

# ============================================================================
# Cleanup
# ============================================================================

clean:
	docker compose down -v --rmi all
	docker compose -f docker-compose.prod.yml down -v --rmi all 2>/dev/null || true
	docker compose -f docker-compose.test.yml down -v --rmi all 2>/dev/null || true
	find . -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name .pytest_cache -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name .ruff_cache -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name .mypy_cache -exec rm -rf {} + 2>/dev/null || true

# ============================================================================
# Utilities
# ============================================================================

shell-backend:
	docker compose exec backend bash

shell-db:
	docker compose exec postgres psql -U app -d aidv

redis-cli:
	docker compose exec redis redis-cli
