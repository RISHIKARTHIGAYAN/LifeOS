# LifeOS — System Architecture

**Version:** 1.0 (Phase 0)  
**Architecture Style:** Modular Monolith + Single Background Worker (Solo-Developer Optimized)

---

## 1. High-Level Architecture Overview

LifeOS uses a **modular monolith** backend in Python (FastAPI) paired with a **Next.js (TypeScript) PWA** frontend, backed by **Supabase** (PostgreSQL, Auth, Private Object Storage) and a **PostgreSQL-backed background worker** for AI document extraction and scheduled notifications.

This architecture avoids microservices, separate message brokers (Redis/RabbitMQ), and heavy DevOps overhead while keeping clean module boundaries that are easy to test and extract later if scale demands.

```mermaid
flowchart LR
    User["User (Web / PWA)"] -->|"HTTPS / TLS"| Next["Next.js App Router + Tailwind + SW"]
    Next -->|"Auth JWT (PKCE / OAuth)"| SupaAuth["Supabase Auth"]
    Next -->|"REST API (Bearer JWT)"| API["FastAPI Modular Monolith"]
    API -->|"Verify JWT"| SupaAuth
    API -->|"SQLAlchemy Async"| DB["PostgreSQL 16 (Supabase)"]
    API -->|"Signed URLs / Private Put"| Storage["Supabase Private Storage"]
    Worker["Python Background Worker"] -->|"FOR UPDATE SKIP LOCKED"| DB
    Worker -->|"Download Private Doc"| Storage
    Worker -->|"OCR / PDF Text + Prompt"| LLM["LLM Provider Abstraction"]
    Worker -->|"Email API"| Email["Email Provider (Resend / SMTP)"]
    Worker -->|"VAPID Web Push"| Push["Browser Push Services"]
```

---

## 2. Technology Stack Evaluation & Justification

| Layer | Recommended Choice | Alternatives Considered | Justification & Deviations |
|---|---|---|---|
| **Frontend** | **Next.js (App Router), React, TypeScript, Tailwind CSS** | Vite + React SPA, Remix | App Router provides clean layouts, SSR/metadata, PWA support, and fast Vercel deployment on free tier. |
| **PWA** | **Native Web Manifest + Lightweight Service Worker (`serwist` or custom SW)** | Full offline-first IndexedDB sync | Supports installability and Web Push notifications without complex offline write-conflict resolution. |
| **Backend** | **Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2.0 (Async), Alembic** | Node.js/NestJS, Django | FastAPI gives async I/O, automatic OpenAPI docs, Pydantic v2 validation, and native access to Python PDF/OCR/AI libraries. |
| **Database** | **PostgreSQL 16 (Supabase)** | Neon, self-hosted Postgres | Relational integrity, JSONB for extraction payloads, `SKIP LOCKED` for job queues, bundled with Auth + Storage on free tier. |
| **Authentication** | **Supabase Auth (JWT + Google OAuth)** | Auth0, Clerk, custom JWT | Free tier covers 50,000 MAUs; handles password hashing, email verification, OAuth, and token rotation securely out of the box. |
| **Object Storage** | **Supabase Storage (Private Bucket)** | AWS S3, Cloudflare R2 | Same project/SDK as Auth & Postgres; supports private buckets and short-lived signed URLs without extra AWS IAM setup. |
| **Background Queue** | **PostgreSQL `background_jobs` table (`SKIP LOCKED`)** | Celery + Redis, Dramatiq + Redis | **Intentional Deviation:** Avoids provisioning and paying for a separate Redis instance in MVP. Easily swappable later behind a `JobQueue` interface. |
| **AI & OCR** | **`pdfplumber` + `rapidocr-onnxruntime` / `pytesseract` + `LLMProvider` (Gemini Flash default)** | AWS Textract, OpenAI-only | Local/open-source PDF/OCR handles 80%+ of extraction at zero API cost; `LLMProvider` abstraction prevents vendor lock-in. |
| **Notifications** | **Resend (Email) + `pywebpush` (VAPID Web Push)** | SendGrid, SES, Firebase FCM | Resend has a generous free tier (3,000/mo) and simple REST API; `pywebpush` uses standard W3C Web Push with zero third-party SDK lock-in. |
| **Hosting (MVP)** | **Vercel (Frontend) + Render/Fly.io/Railway (API + Worker) + Supabase** | AWS ECS, Kubernetes | Zero-ops PaaS free/low-cost tiers suited for a single developer; Dockerfiles ensure portability. |

---

## 3. Backend Modular Monolith Structure

Inside the FastAPI repository, code is organized by domain module with strict dependency rules: routers call services; services call repositories/external adapters; modules communicate via service interfaces or domain events/jobs.

```text
backend/
├── app/
│   ├── main.py                  # FastAPI app factory, middleware, lifespan
│   ├── core/
│   │   ├── config.py            # Pydantic BaseSettings (env-based)
│   │   ├── security.py          # Supabase JWT verification, rate limiter
│   │   ├── database.py          # AsyncEngine, sessionmaker
│   │   ├── storage.py           # Private StorageClient interface + Supabase impl
│   │   ├── llm/                 # LLMProvider interface + Gemini/OpenAI/Mock impls
│   │   └── exceptions.py        # Standard ErrorResponse handlers
│   ├── modules/
│   │   ├── auth/                # User provisioning, /auth/me
│   │   ├── dashboard/           # Aggregated summary queries
│   │   ├── tasks/               # Tasks & Reminders CRUD
│   │   ├── bills/               # Bills, recurring cycle math, payments
│   │   ├── documents/           # Vault CRUD, upload validation, signed URLs
│   │   ├── extractions/         # Extraction review, confirm, reject
│   │   ├── calendar/            # Events CRUD + unified calendar feed
│   │   ├── notifications/       # In-app notifications, push subscriptions
│   │   └── settings/            # Preferences, export, account deletion
│   └── workers/
│       ├── runner.py            # Async worker loop (jobs + reminder scheduler)
│       ├── document_pipeline.py # Download -> OCR/PDF -> LLM -> Save extraction
│       └── notification_dispatch.py # Due reminders -> In-app / Email / Push
├── alembic/                     # Database migrations
└── tests/                       # Unit & integration tests per module
```

---

## 4. Core Request & Async Flows

### 4.1 Authenticated API Request Flow
1. Frontend obtains JWT from Supabase Auth and sends `Authorization: Bearer <jwt>`.
2. FastAPI `get_current_user` dependency verifies signature/claims (`sub`, `exp`, `aud`) and resolves `users` row (auto-provisioning on first login).
3. Service layer executes queries **always scoped by `user_id = current_user.id`**.
4. Sensitive actions (document download URL, extraction confirm, export, account delete) write to `audit_logs`.

### 4.2 Background Worker Loop
A single lightweight Python worker process (`python -m app.workers.runner`) runs two async loops:
1. **Job Consumer Loop (every 2–5s):** Claims `queued` rows from `background_jobs` using `SELECT ... FOR UPDATE SKIP LOCKED` and dispatches `extract_document`, `send_email`, or `delete_storage_object`.
2. **Notification Scheduler & Dispatcher:** Periodically scans due responsibilities across active users, respects quiet hours and per-channel preferences, inserts idempotent `notifications` via `(user_id, dedup_key)`, and dispatches `dispatch_notification` jobs via `ResendEmailProvider` and `PyWebPushProvider`.

---

## 5. Graceful Degradation When AI Is Unavailable

LifeOS is explicitly designed to remain 100% functional without AI:
- **Upload Independence:** `POST /api/v1/documents` stores the file and creates the `documents` row synchronously. Extraction is enqueued asynchronously.
- **Circuit Breaker / Failure Handling:** If the LLM provider returns `429`, `5xx`, or times out, the worker retries with exponential backoff (up to 3 attempts), then marks `extraction_status = 'failed'` (without affecting the stored document).
- **Manual Fallback:** Users can always create Bills, Tasks, Events, and Reminders manually, or edit document metadata directly, and click **Retry Extraction** when AI recovers.

---

## 6. Deployment & Environment Topology

| Environment | Frontend | Backend API & Worker | Database / Auth / Storage |
|---|---|---|---|
| **Local Dev** | `localhost:3000` (Next.js dev) | `localhost:8000` (Docker / Uvicorn + Worker) | Local Postgres (Docker) or Supabase CLI |
| **Staging / Preview** | Vercel Preview | Render / Fly.io staging service | Supabase Staging Project |
| **Production (Beta)** | Vercel | Render / Fly.io (1 API container + 1 Worker container) | Supabase Production Project (Free/Pro) |
