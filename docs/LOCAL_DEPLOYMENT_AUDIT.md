# LifeOS — Local Deployment Architecture Audit (Phase 9.1)

## 1. Current Architecture
- **Frontend**: Next.js 15.5.29 (App Router, React 19, TypeScript, Tailwind CSS) in `frontend/` — **READY**
- **Backend API**: FastAPI modular monolith (`backend/app/main.py`) with `/health` and `/health/ready` (`backend/app/api/health.py`) — **READY**
- **Background Worker**: Unified Python worker (`backend/app/workers/runner.py`) polling PostgreSQL every 3s (documents) and 60s (notifications) — **READY**
- **Database**: PostgreSQL 18.6 (`lifeos` main, `lifeos_test` test) with SQLAlchemy + Alembic — **READY**
- **Private Storage**: Local filesystem (`LOCAL_STORAGE_PATH`) with HMAC-signed URLs + JWT ownership checks — **READY**
- **External AI**: Groq API (`GROQ_API_KEY`) with native PDF text fallback — **NEEDS CONFIGURATION**

## 2. Existing Startup Procedures
- Currently manual per-terminal (`uvicorn app.main:app`, `python -m app.workers.runner`, `npm run start`).
- `scripts/` contains only `host_integration_check.py`; no unified local start/stop/status/backup/restore scripts exist yet — **NEEDS IMPLEMENTATION**.

## 3. Hardware Compatibility
Target machine: Windows 11, Intel Core i7-10750H (6C/12T), 16 GB RAM, GTX 1650 Ti, Node v24.15.0, npm 11.12.1, Python 3.12.10, PostgreSQL 18.6.
- All 5 components (Next.js production server, FastAPI, PostgreSQL, unified worker, local storage) run comfortably together (~1.2–2.0 GB total RAM, <15% idle CPU).
- No local LLM inference is required (Groq is external).

## 4. Runtime Approach Comparison
- **A. Windows-native services/processes**: Lowest RAM/CPU overhead, direct access to existing `.venv`, PostgreSQL 18.6, and local storage, zero containerization overhead.
- **B. Full Docker Compose**: Higher RAM overhead (WSL2/Docker Desktop ~2–4 GB), duplicates existing Windows PostgreSQL 18.6.
- **C. Hybrid**: Splits management unnecessarily.

## 5. Recommended Architecture
- **Approach A (Windows-native services and processes)** — **READY** for Phase 9.2 orchestration. Reuses existing PostgreSQL 18.6, `backend/.venv`, and Next.js production build (`npm run build && npm run start`).

## 6. Proposed Service Topology
1. **PostgreSQL 18.6** (Windows service on `127.0.0.1:5432`, `lifeos` DB).
2. **FastAPI Backend** (`uvicorn app.main:app --host 127.0.0.1 --port 8000`, 1–2 workers).
3. **Unified Worker** (`python -m app.workers.runner`, 1 process).
4. **Next.js Frontend** (`npm run start -- -H 127.0.0.1 -p 3000`).

## 7. Resource Estimates
- PostgreSQL 18.6: ~150–300 MB RAM
- FastAPI (1–2 workers): ~150–250 MB RAM
- Unified Worker: ~120–200 MB RAM
- Next.js Production (`next start`): ~150–300 MB RAM
- **Total**: ~600 MB–1.1 GB RAM (well within 16 GB).

## 8. Database and Storage Safety
- `lifeos` (main) and `lifeos_test` (test) are strictly separated.
- Private document storage (`LOCAL_STORAGE_PATH`) is never served statically.
- **NEEDS CONFIGURATION**: Verify dedicated backup directory and retention policy.

## 9. Security Gaps
- **NEEDS CONFIGURATION** (Pending User Action): Rotate previously exposed `DATABASE_URL` password, `JWT_SECRET_KEY`, `LOCAL_SIGNED_URL_SECRET`, and any integration keys before production-like local launch.
- **NEEDS CONFIGURATION**: Localhost HTTP (`127.0.0.1`) works for core app; LAN/remote private beta or Web Push/Service Workers will require HTTPS (e.g., local TLS reverse proxy).

## 10. External Service Dependencies
- **Groq API** (`GROQ_API_KEY`): Optional; native PDF text extraction works offline. — **NEEDS CONFIGURATION**
- **Email / Web Push**: Console/mock in dev; real SMTP/Resend + VAPID keys needed for live delivery. — **NEEDS CONFIGURATION**

## 11. Backup and Recovery Strategy
- Use `pg_dump --format=custom` against `lifeos` to a local backup folder + copy `LOCAL_STORAGE_PATH`. — **NEEDS IMPLEMENTATION** (`backup-lifeos.ps1`, `restore-lifeos.ps1`).

## 12. Required Operational Scripts (Phase 9.2)
- `scripts/start-lifeos.ps1` — **NEEDS IMPLEMENTATION**
- `scripts/stop-lifeos.ps1` — **NEEDS IMPLEMENTATION**
- `scripts/status-lifeos.ps1` — **NEEDS IMPLEMENTATION**
- `scripts/backup-lifeos.ps1` — **NEEDS IMPLEMENTATION**
- `scripts/restore-lifeos.ps1` — **NEEDS IMPLEMENTATION**

## 13. Local Deployment Implementation Plan (Phase 9.2)
1. Rotate secrets (user action).
2. Implement the 5 PowerShell operational scripts with health/readiness polling and PID/log management.
3. Validate start -> `/health/ready` -> status -> stop cycle.

## 14. Risks and Unresolved Decisions
- Secret rotation pending user action.
- HTTPS/TLS reverse proxy needed only if expanding to LAN/private beta or live Web Push.
