# LifeOS System Architecture

LifeOS is a local-first, self-managed personal operations platform built as a **FastAPI modular monolith** paired with a **Next.js (App Router) frontend**, **PostgreSQL**, **private local filesystem storage**, and a **PostgreSQL-backed background worker**.

## Architecture Diagram

```mermaid
flowchart TB
    User["User (Browser / PWA)"]

    subgraph Frontend["Frontend (Next.js App Router, React 19, TypeScript)"]
        UI["Pages: Dashboard, Vault, Bills, Tasks, Reminders, Calendar, Notifications, Settings"]
        AuthClient["In-Memory Access Token + HttpOnly Refresh Cookie"]
    end

    subgraph Backend["Backend API (FastAPI Modular Monolith)"]
        API["REST API (/api/v1/*)"]
        AuthBoundary["Auth & Ownership Boundary (Argon2id, JWT, HMAC-SHA256 Signed URLs)"]
        Services["Domain Services (Documents, Bills, Tasks, Reminders, Calendar, Notifications)"]
    end

    subgraph Data["Persistence & Private Storage"]
        DB["PostgreSQL 16+ (Users, Domain Tables, Job Queue, Audit Logs)"]
        Storage["Private Local Storage (LOCAL_STORAGE_DIR / Owner-Scoped UUID Paths)"]
    end

    subgraph Worker["Background Worker (app.workers.runner)"]
        DocPipeline["Document Extraction (Native PDF Text + Tesseract OCR)"]
        LLM["LLM Abstraction (Structured JSON Extraction)"]
        Scheduler["Notification Scheduler & Dispatcher"]
    end

    User -->|"HTTPS / HTTP"| UI
    UI --> AuthClient
    AuthClient -->|"Bearer JWT + Credentials"| API
    API --> AuthBoundary
    AuthBoundary --> Services
    Services -->|"SQLAlchemy 2.x Async"| DB
    Services -->|"Owner-Bound Signed URLs"| Storage
    DB <-->|"Poll / Enqueue Jobs"| Worker
    DocPipeline -->|"Read Uploaded File"| Storage
    DocPipeline -->|"Extracted Text"| LLM
    LLM -->|"Pending Review (Explicit User Confirmation)"| DB
    Scheduler -->|"In-App / Email / Web Push"| DB
```

## Data Flow & Security Boundaries

1. **Authentication & Session Boundary:**
   - Passwords are hashed with **Argon2id**.
   - Short-lived JWT access tokens are kept in memory on the frontend; rotating `HttpOnly` refresh cookies (`SameSite=Lax`) are managed by the backend.
   - All domain queries and mutations enforce strict **owner-scoped authorization** (`user_id` ownership checks).

2. **Document Vault & Private Storage Boundary:**
   - Uploaded files are stored under `LOCAL_STORAGE_DIR` in owner-scoped directories, never in a public web root.
   - File previews and downloads require **owner-bound HMAC-SHA256 signed URLs** with expiration checks, and soft-deleted documents are rejected in production.

3. **AI Extraction & Human-in-the-Loop Confirmation:**
   - Uploading a document enqueues a background job in PostgreSQL.
   - `app.workers.runner` extracts text from native PDFs or runs **Tesseract OCR** on scanned PDFs/images, then calls the configured LLM provider to produce structured JSON with per-field confidence scores.
   - Extracted fields are saved in a **pending review** state; bills or other linked records are only created after **explicit user confirmation** in the UI.
