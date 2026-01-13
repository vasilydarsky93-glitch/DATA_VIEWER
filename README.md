# AI Data Viewer v1.0

Production-ready platform for managing AI evaluation datasets and samples.

## Features

- **Dataset Management**: Import and manage evaluation datasets from CSV/XLSX files
- **Sample Viewer**: Browse and inspect individual data samples
- **Task Types**: Support for classification, semantic, generative, RAG, and agent evaluations
- **Async Processing**: Background task processing with Celery
- **S3 Storage**: Object storage for raw files and artifacts (MinIO compatible)

## Quick Start

### Development

```bash
# Copy environment template and configure
cp env.template .env

# Start all services
make dev

# Or manually
docker compose up -d --build
```

**Access points:**
- Backend API: http://localhost:8000/docs
- Frontend: http://localhost:5173
- MinIO Console: http://localhost:9001

### Production

```bash
# Configure production environment
cp env.template .env
# Edit .env with production values!

# Build and start production stack
make prod-up

# Or manually
docker compose -f docker-compose.prod.yml up -d
```

## Architecture

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   Nginx     │────▶│   Frontend  │     │   MinIO     │
│   (Proxy)   │     │   (React)   │     │   (S3)      │
└──────┬──────┘     └─────────────┘     └──────▲──────┘
       │                                       │
       ▼                                       │
┌─────────────┐     ┌─────────────┐     ┌──────┴──────┐
│   Backend   │────▶│   Worker    │────▶│  PostgreSQL │
│  (FastAPI)  │     │  (Celery)   │     │             │
└──────┬──────┘     └──────┬──────┘     └─────────────┘
       │                   │
       └───────┬───────────┘
               ▼
        ┌─────────────┐
        │    Redis    │
        └─────────────┘
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/v1/datasets` | List all datasets |
| GET | `/api/v1/datasets/{id}` | Get dataset details |
| POST | `/api/v1/datasets/import` | Import CSV/XLSX file |
| DELETE | `/api/v1/datasets/{id}` | Delete dataset |
| GET | `/api/v1/datasets/{id}/samples` | List dataset samples |
| GET | `/api/v1/datasets/{id}/stats` | Get dataset statistics |
| GET | `/api/v1/samples/{id}` | Get sample details |
| PATCH | `/api/v1/samples/{id}` | Update sample |
| DELETE | `/api/v1/samples/{id}` | Delete sample |
| GET | `/health` | Health check |
| GET | `/ready` | Readiness check (with DB) |

## Development Commands

```bash
# Start development environment
make dev

# Run tests
make test          # In Docker
make test-local    # Locally
make test-cov      # With coverage

# Code quality
make lint          # Run linters
make format        # Format code

# Database
make migrate       # Run migrations
make migrate-new NAME=add_users  # Create migration

# Logs and debugging
make logs          # Tail all logs
make shell-backend # Shell into backend container
make shell-db      # PostgreSQL shell
```

## Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `APP_ENV` | Environment (dev/staging/production) | `dev` |
| `SECRET_KEY` | Application secret (min 32 chars) | Required |
| `DATABASE_URL` | PostgreSQL connection string | Required |
| `REDIS_URL` | Redis connection string | `redis://localhost:6379/0` |
| `S3_ENDPOINT` | S3/MinIO endpoint | `http://localhost:9000` |
| `S3_ACCESS_KEY` | S3 access key | Required |
| `S3_SECRET_KEY` | S3 secret key | Required |
| `S3_BUCKET` | S3 bucket name | `aidv` |
| `CORS_ALLOW_ORIGINS` | Allowed CORS origins (comma-separated) | `http://localhost:5173` |
| `MAX_UPLOAD_SIZE_MB` | Maximum file upload size | `100` |
| `LOG_LEVEL` | Logging level | `INFO` |
| `LOG_FORMAT` | Log format (json/text) | `json` |

## Project Structure

```
├── backend/
│   ├── app/
│   │   ├── api/v1/          # API routes
│   │   ├── core/            # Settings, middleware, logging
│   │   ├── db/              # Database configuration
│   │   ├── models/          # SQLAlchemy models
│   │   ├── schemas/         # Pydantic schemas
│   │   ├── services/        # Business logic
│   │   ├── s3/              # S3 client
│   │   └── worker/          # Celery tasks
│   ├── alembic/             # Database migrations
│   ├── tests/               # Test suite
│   ├── Dockerfile           # Development image
│   └── Dockerfile.prod      # Production image
├── frontend/
│   ├── src/
│   ├── Dockerfile           # Development image
│   └── Dockerfile.prod      # Production image (with nginx)
├── nginx/
│   └── nginx.conf           # Reverse proxy configuration
├── docker-compose.yml       # Development stack
├── docker-compose.prod.yml  # Production stack
├── docker-compose.test.yml  # Test environment
└── Makefile                 # Development commands
```

## Security Considerations

### Production Checklist

- [ ] Change all default passwords in `.env`
- [ ] Set strong `SECRET_KEY` (use `openssl rand -hex 32`)
- [ ] Configure proper `CORS_ALLOW_ORIGINS`
- [ ] Enable HTTPS with valid certificates
- [ ] Set up firewall rules (only expose ports 80/443)
- [ ] Configure log aggregation
- [ ] Set up monitoring and alerting
- [ ] Enable database backups
- [ ] Review and restrict API rate limits

### Security Features

- **Rate Limiting**: Configurable per-IP rate limits
- **Request Tracing**: Unique request IDs for debugging
- **Input Validation**: Pydantic schemas with strict validation
- **SQL Injection Protection**: SQLAlchemy ORM with parameterized queries
- **File Upload Validation**: Type and size restrictions
- **Security Headers**: X-Frame-Options, X-Content-Type-Options, etc.
- **Non-root Containers**: Production images run as non-root user

## Testing

```bash
# Run all tests
make test

# Run with coverage
make test-cov

# Run specific test file
cd backend && pytest tests/api/test_datasets.py -v

# Run specific test
cd backend && pytest tests/api/test_datasets.py::TestListDatasets -v
```

## Database Migrations

```bash
# Apply all pending migrations
make migrate

# Create new migration
make migrate-new NAME=add_user_table

# Rollback last migration
make migrate-down
```

## Monitoring

### Health Checks

- `/health` - Basic health check (always returns 200 if app is running)
- `/healthz` - Kubernetes liveness probe
- `/ready` - Readiness probe (checks database connection)

### Metrics (Planned)

- Prometheus metrics endpoint at `/metrics`
- Grafana dashboards for monitoring

## License

MIT License - see LICENSE file for details.
