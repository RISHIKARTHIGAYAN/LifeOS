# LifeOS

> **"Your life. Organised. Automatically."**

LifeOS is a **local-first, self-managed, AI-assisted personal operations platform** for organizing bills, personal documents, warranties, tasks, reminders, and calendar events in one private workspace.

> **Project Status:** Local-first MVP. Designed and verified for self-managed local execution (Windows PowerShell & Docker Compose). Not packaged as a managed cloud SaaS.

---

## Problem Statement

Personal administrative data—utility bills, receipts, warranties, tax/education documents, recurring reminders, and deadlines—is usually scattered across email inboxes, cloud drives, and note apps. LifeOS consolidates these workflows into a single, owner-isolated system where documents can be stored privately, parsed with AI-assisted extraction, and reviewed before any financial or operational record is created.

---

## Key Implemented Features

- **Self-Managed Authentication:** Email/password registration, Argon2id password hashing, short-lived JWT access tokens (in-memory on the client), rotating `HttpOnly` refresh cookies, email verification, password reset, and session revocation.
- **Document Vault:** Private local filesystem storage (`LOCAL_STORAGE_DIR`), owner-bound HMAC-SHA256 signed preview/download URLs, soft-delete Trash with restore and permanent purge.
- **AI-Assisted Document Extraction (Human-in-the-Loop):** Asynchronous background worker extracts native PDF text (or runs Tesseract OCR on scanned PDFs/images) and uses an LLM abstraction to propose structured fields with confidence scores. Extracted data always requires **explicit user confirmation** before creating linked bills.
- **Bills & Payment Tracking:** Recurring and one-time bills, decimal-precision amounts, status/frequency filtering, and immutable payment history.
- **Tasks, Reminders & Unified Calendar:** Task CRUD with due dates/times, recurring reminders with snooze/complete/dismiss actions, and a unified calendar feed (Month, Week, Day, and Agenda views).
- **Notifications & Preferences:** In-app notification center, quiet hours, lead-time preferences, optional Resend email delivery, and optional Web Push subscriptions.
- **Privacy & Backup Tooling:** Data export, password-confirmed account deletion, and PowerShell scripts for atomic PostgreSQL + private storage backup and restore (`scripts/backup-lifeos.ps1`, `scripts/restore-lifeos.ps1`).

---

## Screenshots

### Dashboard

![LifeOS Dashboard](docs/screenshots/dashboard.png)
*Unified overview of items needing attention, due today, upcoming payments, reminders, and quick actions.*

### Bills & Subscriptions and Calendar

| Bills & Subscriptions | Calendar |
| :---: | :---: |
| ![LifeOS Bills & Subscriptions](docs/screenshots/bills-subscriptions.png) | ![LifeOS Calendar](docs/screenshots/calendar.png) |
| *Track upcoming, due-soon, and overdue bills with status and frequency filters.* | *Unified Month, Week, Day, and Agenda view across events, bills, tasks, reminders, and document expiries.* |

### Document Vault

![LifeOS Document Vault](docs/screenshots/document-vault.png)
*Private encrypted document storage with drag-and-drop upload and optional AI extraction review.*

---

## Screens & Modules Overview

| Module | Route | Purpose |
| :--- | :--- | :--- |
| **Dashboard** | `/dashboard` | Unified summary of upcoming bills, tasks, reminders, and recent activity |
| **Document Vault** | `/vault`, `/vault/[id]` | Upload, preview, Trash management, and AI extraction review |
| **Bills** | `/bills` | Manage recurring/one-time bills and record payments |
| **Tasks** | `/tasks` | Track tasks with due dates, priorities, and completion |
| **Reminders** | `/reminders` | Active, completed, and dismissed reminders with snooze & recurrence |
| **Calendar** | `/calendar` | Unified Month/Week/Day/Agenda view across events, bills, tasks, and reminders |
| **Notifications** | `/notifications` | Filterable notification center (All, Unread, Read) |
| **Settings** | `/settings` | Profile, preferences, notification lead times, security, export, and account deletion |

---

## Technology Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript (strict), Tailwind CSS v4, PWA
- **Backend:** Python 3.12+, FastAPI (modular monolith), Pydantic v2, SQLAlchemy 2.x (Async), Alembic
- **Database:** PostgreSQL 16+ (verified on PostgreSQL 18)
- **Authentication:** Argon2id + JWT access tokens + rotating `HttpOnly` refresh cookies
- **Document Storage:** Private local filesystem (`LOCAL_STORAGE_DIR`) with HMAC-SHA256 signed URLs
- **Background Worker:** PostgreSQL-backed worker (`app.workers.runner`)
- **AI / OCR (Optional):** LLM API abstraction (`LLM_API_KEY`) + PDF text extraction + Tesseract OCR
- **Tooling & CI:** Docker Compose, GitHub Actions, Ruff, Pytest, ESLint, Vitest

---

## Architecture Overview

LifeOS separates the Next.js frontend, FastAPI REST API, PostgreSQL database, private document storage, and background worker into clear security and data-flow boundaries. See [docs/architecture.md](docs/architecture.md) for the full Mermaid architecture diagram and security boundary details.

---

## Local Setup (Windows PowerShell)

### Prerequisites

- **Python 3.12+**
- **Node.js 22+** and **npm**
- **PostgreSQL 16+** (local installation or Docker Compose)
- *(Optional)* **Tesseract OCR** for scanned PDFs/images, and an `LLM_API_KEY` for AI extraction

### 1. Environment Configuration

Copy `.env.example` to `backend/.env` (and optionally `frontend/.env.local`):

```powershell
Copy-Item .env.example backend\.env
```

Required placeholders in `backend/.env`:
- `ENVIRONMENT=development`
- `DATABASE_URL=postgresql+asyncpg://<user>:<password>@127.0.0.1:5432/lifeos`
- `TEST_DATABASE_URL=postgresql+asyncpg://<user>:<password>@127.0.0.1:5432/lifeos_test`
- `JWT_SECRET_KEY=<random-secret-min-32-chars>`
- `LOCAL_SIGNED_URL_SECRET=<random-secret-min-32-chars>`
- `LOCAL_STORAGE_DIR=.local_storage`
- `LOCAL_EXPORT_DIR=.local_exports`
- `CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000,http://localhost:3100,http://127.0.0.1:3100`
- `FRONTEND_BASE_URL=http://127.0.0.1:3100`

Optional `frontend/.env.local` (if using a non-default API port such as `8001`):
- `NEXT_PUBLIC_API_URL=http://127.0.0.1:8001`

> **Security:** Never commit `.env`, `backend/.env`, `frontend/.env.local`, or real secrets. Use matching hostnames (`127.0.0.1` for both frontend and backend, or `localhost` for both) so `SameSite=Lax` `HttpOnly` refresh cookies work across ports.

### 2. Database Migrations

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
alembic upgrade head
```

### 3. Start Backend, Worker, and Frontend

**Backend API (port 8001):**
```powershell
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8001
```

**Background Worker (document extraction + notification scheduler/dispatcher):**
```powershell
cd backend
.\.venv\Scripts\python.exe -m app.workers.runner
```

**Frontend (port 3100):**
```powershell
cd frontend
$env:NEXT_PUBLIC_API_URL="http://127.0.0.1:8001"
npm run dev -- --hostname 127.0.0.1 --port 3100
```

### 4. Docker Compose (Optional)

```powershell
docker compose up --build
```

---

## Testing & Quality Checks

### Backend (uses isolated `lifeos_test` database)
```powershell
cd backend
.\.venv\Scripts\python.exe -m ruff check app tests alembic
.\.venv\Scripts\python.exe -m pytest -v
```

### Frontend
```powershell
cd frontend
npm run lint
npm run typecheck
npm test -- --run
npm run build
```

---

## Security & Local-Storage Model

- **Owner-Scoped Authorization:** Every API endpoint enforces ownership against the authenticated `user_id`.
- **Private Storage:** Uploaded documents are stored outside any public static directory and served only through short-lived, owner-bound HMAC-SHA256 signed URLs.
- **No Unattended AI Mutations:** AI extraction writes to a `pending_review` state; linked bills are created only after explicit user confirmation.

---

## Known Limitations & Roadmap

- **Local-First MVP:** Currently targets single-node local execution with local filesystem storage (`STORAGE_BACKEND=local`).
- **Cloud Object Storage:** S3-compatible storage (`STORAGE_BACKEND=s3`) is planned for future cloud deployments.
- **Visual Assets:** UI screenshots are not yet included in the repository.

---

## Contributing

Issues and pull requests are welcome for bug fixes, documentation improvements, and test coverage. Please run the backend (`ruff`, `pytest`) and frontend (`lint`, `typecheck`, `test`, `build`) checks before submitting changes.

---

## License

Licensed under the [MIT License](LICENSE) — Copyright (c) 2026 Rishi Karthigayan S.
