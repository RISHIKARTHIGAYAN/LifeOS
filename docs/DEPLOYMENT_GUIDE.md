# LifeOS Deployment Guide

## Pre-Deployment Steps

1. Complete [SECRET_ROTATION.md](./SECRET_ROTATION.md) and populate production environment variables per [PRODUCTION_SETUP.md](./PRODUCTION_SETUP.md).
2. Provision PostgreSQL 16+ and a persistent storage volume for `LOCAL_STORAGE_PATH`.
3. Run `alembic upgrade head` against the production database after taking a backup.

## Process Startup

- **Backend API**: `uvicorn app.main:app --host 0.0.0.0 --port 8000`
- **Background Worker**: `python -m app.workers.runner`
- **Frontend**: `npm run build && npm run start` (Next.js on port 3000)
- **Reverse Proxy**: Terminate TLS (HTTPS) in front of Frontend and Backend API; enforce `CORS_ORIGINS` and secure cookies.

## Post-Deployment Verification

- `GET /health` returns `200 OK` (liveness).
- `GET /health/ready` returns `200 OK` (database connectivity).
