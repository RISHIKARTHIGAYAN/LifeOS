# LifeOS — Architecture Decision Records (ADRs) & Risk Register

**Version:** 1.0 (Phase 0)

---

## 1. Architecture Decision Records

### ADR-001: Modular Monolith over Microservices
- **Decision:** Build the FastAPI backend as a single modular monolith with domain modules (`auth`, `dashboard`, `tasks`, `bills`, `documents`, `extractions`, `calendar`, `notifications`, `settings`) and one background worker process.
- **Rationale:** A single developer cannot afford the deployment, distributed tracing, and network serialization overhead of microservices. Domain boundaries inside `app/modules/` keep code clean and extractable later.
- **Trade-offs:** All modules share one Python runtime and PostgreSQL database; mitigated by strict module interfaces.

### ADR-002: PostgreSQL-Backed Job Queue (`SKIP LOCKED`) over Redis/Celery
- **Decision:** Use a `background_jobs` PostgreSQL table with `SELECT ... FOR UPDATE SKIP LOCKED` for async AI extraction and email/push jobs instead of adding Redis + Celery.
- **Rationale:** Eliminates an extra stateful infrastructure dependency (Redis) on free-tier hosting, keeps job creation transactional with DB writes, and is trivial to operate for MVP scale (< 10k jobs/day).
- **Trade-offs:** Slightly higher DB polling load; mitigated by a 2–5s poll interval and partial index on `(status, run_after) WHERE status = 'queued'`. Can be swapped behind a queue interface if throughput grows.

### ADR-003: Supabase for Auth, PostgreSQL, and Private Storage
- **Decision:** Standardize on Supabase for managed PostgreSQL 16, Supabase Auth (JWT + Google OAuth), and Private Object Storage (`user-documents` bucket).
- **Rationale:** Consolidates three critical backend services under one generous free tier, avoids custom password-hashing/session-rotation bugs, and provides short-lived signed URLs out of the box.
- **Trade-offs:** Mild vendor coupling to Supabase Auth/Storage SDKs; mitigated by isolating auth verification in `core/security.py` and storage behind a `StorageClient` protocol in `core/storage.py`.

### ADR-004: Local PDF/OCR First + Pluggable `LLMProvider`
- **Decision:** Extract text deterministically using `pdfplumber` and local OCR (`rapidocr-onnxruntime` / `pytesseract`) before calling an abstracted `LLMProvider` (Gemini Flash default) for structured JSON extraction.
- **Rationale:** Avoids sending raw multi-megabyte PDFs to expensive vision APIs when text is already present, reduces token usage, and keeps LLM providers swappable (`Gemini`, `OpenAI`, `Ollama`, `Mock`).
- **Trade-offs:** Local OCR adds ~200–400 MB to the worker Docker image; acceptable for a single worker container.

### ADR-005: Mandatory Human-in-the-Loop Confirmation for AI Extractions
- **Decision:** AI extraction outputs are saved in `document_extractions` with `status = 'pending_review'` and never automatically create `bills`, `events`, or `reminders`.
- **Rationale:** Prevents LLM hallucinations or prompt-injection payloads from polluting user financial/schedule records.
- **Trade-offs:** Adds one extra review click for the user; mitigated by a clean side-by-side review UI and confidence highlighting.

### ADR-006: `NUMERIC(12,2)` + ISO 4217 `currency_code` (Default `INR`)
- **Decision:** Store monetary amounts as `NUMERIC(12,2)` alongside `currency_code VARCHAR(3)` defaulting to `'INR'`.
- **Rationale:** Exact decimal arithmetic without floating-point drift and seamless future multi-currency support.

### ADR-007: Layered Backend Package Layout & `/health/ready` Probe (Phase 1 Alignment)
- **Decision:** Organize `backend/app/` by technical layer (`api/`, `core/`, `db/`, `models/`, `schemas/`, `services/`, `repositories/`) and expose readiness at `GET /health/ready` alongside `GET /health`.
- **Rationale:** Matches FastAPI/SQLAlchemy best practices for clean dependency direction (`api -> services -> repositories -> models`) and groups system probes cleanly under `/health/*`.

---

## 2. External Service Dependencies

| Service | Purpose | Free-Tier / MVP Fit | Fallback if Unavailable |
|---|---|---|---|
| **Supabase (Postgres, Auth, Storage)** | Core DB, Auth, Private Files | Free tier (500 MB DB, 1 GB storage, 50k MAU) | Standard Postgres + S3-compatible storage (Dockerizable) |
| **Google AI Studio (Gemini Flash)** | Structured JSON extraction | Free tier / low-cost pay-as-you-go | `LLMProvider` swap to OpenAI/Ollama; manual entry always works |
| **Resend** | Transactional reminder emails | Free tier (3,000 emails/mo) | Standard SMTP adapter (`aiosmtplib`) |
| **Vercel** | Next.js frontend hosting | Hobby free tier | Dockerized Next.js on Render/Fly.io |
| **Render / Fly.io** | FastAPI API + Worker containers | Free / ~$5–7/mo starter | Any Docker host |

---

## 3. Technical & Security Risks Register

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **OCR accuracy on skewed/low-light phone photos of Indian receipts** | High | Medium | Confidence indicators (`< 0.75` highlighted), manual edit form, optional multimodal vision fallback |
| **Free-tier cold starts / worker sleep on PaaS** | Medium | Medium | Separate lightweight worker or health-ping; `background_jobs` persists across restarts |
| **Prompt injection embedded in third-party PDFs** | Medium | High | XML sandboxing, zero LLM tool access, Pydantic schema validation, mandatory user confirmation |
| **Cross-user data leak (IDOR)** | Low | Critical | Mandatory `user_id` scoping in all services, `404` on mismatch, automated IDOR tests in CI, Supabase RLS |
| **Scope creep delaying solo launch** | High | High | Strict adherence to `MVP_SCOPE.md`; defer household sharing, Gmail sync, and chat assistant to v2.0 |

---

## 4. Cross-Document Consistency Verification

A Phase 0 consistency check across all 10 documents confirms:
- **Module Count & Names:** All 9 MVP modules match identically across `PRODUCT_REQUIREMENTS.md`, `MVP_SCOPE.md`, `SYSTEM_ARCHITECTURE.md`, and `API_SPECIFICATION.md`.
- **Database Entities & Endpoints:** All 13 tables in `DATABASE_DESIGN.md` map 1:1 to the API endpoints in `API_SPECIFICATION.md` and requirements in `PRODUCT_REQUIREMENTS.md`.
- **Status Enums & Defaults:** `extraction_status`, `billing_cycle`, `bills.status`, `tasks.status`, `reminders.status`, `INR` default currency, `Asia/Kolkata` default timezone, `DD/MM/YYYY` default date format, 10 MB max upload, and 120s signed URL TTL are consistent across all documents.
- **No Conflicting Requirements:** Manual-first operation ("useful without AI") and human-in-the-loop confirmation are consistently enforced across PRD, AI Pipeline, and Testing Strategy.
