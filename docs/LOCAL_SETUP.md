# LifeOS — Local Setup & Execution Guide

This guide explains how to run the complete **LifeOS** stack locally without requiring paid or external cloud credentials.

---

## 1. Required Software

- **Python 3.12+**
- **Node.js 22+** and **npm**
- **PostgreSQL 16+** (or **Docker Desktop** / Docker Compose)
- **Optional:** `tesseract` OCR binary (for local OCR on scanned PDFs/images)

---

## 2. Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

For local PostgreSQL on port `5433`:
```env
DATABASE_URL=postgresql+asyncpg://lifeos:lifeos_dev_password_change_me@127.0.0.1:5433/lifeos
TEST_DATABASE_URL=postgresql+asyncpg://lifeos:lifeos_dev_password_change_me@127.0.0.1:5433/lifeos_test
LOCAL_STORAGE_DIR=.local_storage
LOCAL_EXPORT_DIR=.local_exports
LOCAL_SIGNED_URL_SECRET=change-me-local-dev-secret-32-chars
```

> **Note on External Credentials:**
> - **Supabase Auth:** Required for interactive browser login/signup (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_JWT_SECRET`). Automated backend/frontend tests use isolated JWT fixtures.
> - **Supabase Storage:** Optional locally. When `SUPABASE_SERVICE_ROLE_KEY` is unset in `development`/`test`, `LocalDevStorageClient` stores files privately in `backend/.local_storage/` and serves them via HMAC-signed URLs.
> - **AI / Email / Web Push:** Optional locally. Without `LLM_API_KEY`, `RESEND_API_KEY`, or `VAPID_*` keys, manual Vault management, Tasks, Reminders, Bills, Calendar, In-App Notifications, Data Export, and Account Deletion all continue working normally.

---

## 3. Database Setup & Migrations

### Option A: Docker Compose (if Docker daemon is running)
```bash
docker compose up --build
```
This starts PostgreSQL (`5432`), FastAPI (`8000`), Background Worker, and Next.js (`3000`).

### Option B: Local PostgreSQL (Port 5433)
1. Ensure PostgreSQL is running on port `5433` with role `lifeos` and databases `lifeos` and `lifeos_test`.
2. Apply all Alembic migrations:
```bash
cd backend
.\.venv\Scripts\activate   # macOS/Linux: source .venv/bin/activate
alembic upgrade head
```

---

## 4. Starting Services Locally (4 Terminals)

1. **PostgreSQL:** Running on `127.0.0.1:5433` (or `5432` if configured).
2. **Backend API (`http://localhost:8000`):**
   ```bash
   cd backend
   .\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
   ```
   Verify health: `GET http://localhost:8000/health` and `GET http://localhost:8000/health/ready`.
3. **Background Worker:**
   ```bash
   cd backend
   .\.venv\Scripts\python.exe -m app.workers.runner
   ```
4. **Frontend (`http://localhost:3000`):**
   ```bash
   cd frontend
   npm run dev
   ```

---

## 5. Running All Tests & Quality Checks

### Backend
```bash
cd backend
ruff check app tests alembic
pytest -v
```

### Frontend
```bash
cd frontend
npm run lint
npm run typecheck
npm test
npm run build
```

---

## 6. Stopping All Services

- Press `Ctrl+C` in the Backend, Worker, and Frontend terminals.
- If using Docker Compose: `docker compose down`.
- If using local `pg_ctl`: `pg_ctl -D <data_dir> stop`.

---

## 7. Known Local Limitations

- Interactive browser login requires a configured Supabase Auth project; backend & frontend test suites validate auth and flows via isolated fixtures.
- Live Resend email delivery, live VAPID Web Push delivery, live Supabase Storage, and live Gemini AI extraction require their respective credentials in `.env`.
