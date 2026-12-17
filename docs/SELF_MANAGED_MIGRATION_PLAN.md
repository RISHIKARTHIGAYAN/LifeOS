# LifeOS — Self-Managed Infrastructure Migration Assessment

> **Status:** Assessment Only (No application code, migrations, or environment files modified)  
> **Date:** 2026-12-12  
> **Scope:** Remove Supabase as a mandatory infrastructure dependency and transition LifeOS (Phases 0–5) to a fully self-managed architecture (FastAPI + PostgreSQL + Backend Auth + Private Filesystem Storage).

---

## 1. Current Architecture & Supabase Dependency Map

LifeOS currently uses Supabase for **two responsibilities only**:
1. **Authentication & Identity Issuance** (`Supabase Auth` via `@supabase/supabase-js` on the frontend and `SupabaseJWTVerifier` on the backend).
2. **Private Document Object Storage** (`Supabase Storage` via `SupabaseStorageClient` on the backend, with `LocalDevStorageClient` already implemented as a development/test fallback).

**PostgreSQL, background jobs, AI extraction, email, and web push are already self-managed or provider-abstracted:**
- **Database:** Standard PostgreSQL 16 (`postgres:16-alpine` in `docker-compose.yml` and `.github/workflows/ci.yml`) accessed via SQLAlchemy 2.0 async + `asyncpg` + Alembic.
- **Background Worker:** PostgreSQL-backed `background_jobs` table (`backend/app/workers/runner.py`).
- **AI & OCR:** `LLMProvider` (`backend/app/core/llm.py`) and `OCRProvider` (`backend/app/core/ocr.py`).
- **Notifications:** `EmailProvider` (`backend/app/core/email.py`) and `PushProvider` (`backend/app/core/push.py`).

### 1.1 Supabase Dependency Inventory

| Layer | File | Current Supabase Usage |
|---|---|---|
| **Env / Config** | `.env.example` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `SUPABASE_JWT_SECRET`, `SUPABASE_JWT_AUDIENCE`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`. |
| **Backend Config** | `backend/app/core/config.py` | `Settings.supabase_*` fields, `supabase_issuer`, `supabase_jwks_url`, `is_supabase_storage_configured`. |
| **Backend Auth** | `backend/app/core/security.py` | `SupabaseJWTVerifier` (HS256 via `supabase_jwt_secret`, RS256/ES256 via `PyJWKClient` fetching `supabase_jwks_url`). |
| **Backend Deps** | `backend/app/api/deps.py` | `get_jwt_verifier()` instantiates `SupabaseJWTVerifier`; `get_current_claims()` verifies Bearer token; `get_current_user()` calls `AuthService.get_or_provision_user()`. |
| **Backend Auth Service** | `backend/app/services/auth_service.py` | Just-in-time provisioning from `AuthenticatedClaims` (`claims.user_id` as `users.id`), email sync from JWT claims, profile updates, logout audit logging. |
| **Backend Storage** | `backend/app/core/storage.py` | `SupabaseStorageClient` (REST calls to `/storage/v1/object/...` using `supabase_service_role_key`); `get_storage_client()` restricts `LocalDevStorageClient` to `environment in {"development", "test"}` and raises `503 STORAGE_NOT_CONFIGURED` in staging/production. |
| **Backend Documents** | `backend/app/services/document_service.py`, `backend/app/schemas/document.py` | `create_download_url()` returns `storage_backend: Literal["supabase", "local_dev"]` based on `isinstance(self._storage, LocalDevStorageClient)`. |
| **Backend Account Purge** | `backend/app/services/settings_service.py` | `delete_account()` calls `DELETE {supabase_url}/auth/v1/admin/users/{user.id}` when `is_supabase_storage_configured` is `True`. |
| **Frontend Package** | `frontend/package.json`, `frontend/package-lock.json` | `@supabase/supabase-js` (`^2.49.1`). |
| **Frontend Env & Client** | `frontend/src/lib/env.ts`, `frontend/src/lib/supabase.ts` | `env.supabaseUrl`, `env.supabaseAnonKey`, `isSupabaseConfigured()`, `getSupabaseClient()` singleton. |
| **Frontend API Client** | `frontend/src/lib/api-client.ts` | `getAccessToken()` reads `supabase.auth.getSession()`; `resolveSignedUrl()` handles relative/absolute URLs; `settingsApi.downloadExportBlob()` attaches Bearer token. |
| **Frontend Auth UI** | `frontend/src/components/auth/AuthForm.tsx` | Uses `supabase.auth.signInWithPassword`, `supabase.auth.signUp`, and `supabase.auth.signInWithOAuth({ provider: "google" })`. Shows warning banner when Supabase env vars are missing. |
| **Frontend OAuth Callback** | `frontend/src/app/auth/callback/page.tsx` | Calls `supabase.auth.getSession()` after OAuth redirect. |
| **Frontend Protected Route** | `frontend/src/app/(protected)/layout.tsx` | Checks `supabase.auth.getSession()` before calling `authApi.getMe()`; calls `supabase.auth.signOut()` on 401 or user sign-out. |
| **Frontend Settings** | `frontend/src/app/(protected)/settings/page.tsx` | Calls `supabase.auth.signOut()` after `settingsApi.deleteAccount()`. |
| **Frontend Types** | `frontend/src/types/core.ts` | `SignedDownloadUrl.storage_backend: "supabase" \| "local_dev"`. |
| **Backend Tests** | `backend/tests/conftest.py`, `test_auth.py`, `test_documents.py`, `test_extractions_and_worker.py`, `test_phase5_privacy_and_e2e.py` | `TEST_SUPABASE_URL`, `make_hs256_token()`, `test_me_supports_rs256_jwks_verification`, `supabase_url`/`supabase_jwt_secret` overrides. |
| **Frontend Tests** | `frontend/src/__tests__/auth.test.tsx`, `protected-layout.test.tsx`, `calendar-and-notifications.test.tsx` | Tests for unconfigured Supabase notice and `vi.mock("@/lib/supabase")`. |
| **Docs** | `README.md`, `docs/AI_DOCUMENT_PIPELINE.md`, `API_SPECIFICATION.md`, `ARCHITECTURE_DECISIONS.md`, `DATABASE_DESIGN.md`, `DEVELOPMENT_ROADMAP.md`, `LOCAL_SETUP.md`, `MVP_SCOPE.md`, `PRODUCT_REQUIREMENTS.md`, `SECURITY_AND_PRIVACY.md`, `SYSTEM_ARCHITECTURE.md` | Document Supabase Auth & Storage as the active architecture. |

### 1.2 User ID Storage & Foreign-Key Audit

All user-owned data in PostgreSQL already references `users.id` (`UUID`, `PG_UUID(as_uuid=True)`):
- `users.id` (PK, currently has **no** `server_default` because Supabase Auth supplied the UUID in the JWT `sub` claim).
- `user_preferences.user_id` -> `users.id` (`ON DELETE CASCADE`)
- `tasks.user_id` -> `users.id` (`ON DELETE CASCADE`)
- `reminders.user_id` -> `users.id` (`ON DELETE CASCADE`)
- `bills.user_id` -> `users.id` (`ON DELETE CASCADE`)
- `bill_payments.user_id` -> `users.id` (`ON DELETE CASCADE`)
- `documents.user_id` -> `users.id` (`ON DELETE CASCADE`)
- `document_extractions.user_id` -> `users.id` (`ON DELETE CASCADE`)
- `events.user_id` -> `users.id` (`ON DELETE CASCADE`)
- `notifications.user_id` -> `users.id` (`ON DELETE CASCADE`)
- `push_subscriptions.user_id` -> `users.id` (`ON DELETE CASCADE`)
- `background_jobs.user_id` -> `users.id` (`ON DELETE CASCADE`)
- `audit_logs.user_id` -> `users.id` (`ON DELETE SET NULL`)

Because `users.id` is a standard UUID primary key in PostgreSQL, transitioning to backend-generated UUIDs (`uuid.uuid4()` / `gen_random_uuid()`) preserves 100% of existing user IDs and foreign-key relationships.

### 1.3 PostgreSQL Configuration & Connection Failure Audit

- **Engine & Pooling (`backend/app/db/session.py`):** Uses `create_async_engine(..., pool_pre_ping=True, future=True)` and `AsyncSessionLocal` with `expire_on_commit=False`. `pool_pre_ping=True` protects against stale/dropped connections.
- **Health/Readiness (`backend/app/api/health.py`):** `GET /health` is DB-free liveness; `GET /health/ready` runs `SELECT 1` and returns `503 Service Unavailable` (`{"status": "not_ready", "database": "unavailable"}`) on DB failure.
- **Worker Resilience (`backend/app/workers/runner.py`):** Catches exceptions in `worker_loop()`, logs them, and sleeps `poll_interval_seconds` before retrying.
- **Gaps Identified:**
  1. `backend/app/main.py` lifespan does not verify DB connectivity or run a startup check for required production secrets.
  2. `docker-compose.yml` does **not** mount a shared volume between `backend` and `worker` for `.local_storage`. In Docker, `lifeos-backend` and `lifeos-worker` currently have separate container filesystems, meaning the worker cannot read uploaded files for OCR/extraction or delete objects when using `LocalDevStorageClient`.

---

## 2. Exact Files Requiring Modification

### Backend
- `backend/pyproject.toml` — Add `argon2-cffi` (for Argon2id password hashing).
- `backend/app/core/config.py` — Replace `supabase_*` settings with self-managed JWT, auth, email fallback, and storage settings (`jwt_secret_key`, `jwt_algorithm`, `access_token_expire_minutes`, `refresh_token_expire_days`, `storage_backend`, `local_storage_dir`, `local_signed_url_secret`, `frontend_base_url`, `cookie_secure`, etc.).
- `backend/app/core/security.py` — Replace `SupabaseJWTVerifier` with `JWTService` (access token creation + verification) and `PasswordHasher` (Argon2id hash + verify + rehash check) + opaque token generation/hashing helpers.
- `backend/app/core/storage.py` — Remove `SupabaseStorageClient`; promote `LocalDevStorageClient` to `LocalFilesystemStorageClient` (enabled in all environments when `storage_backend == "local"`); keep `StorageClient` `Protocol` for future S3-compatible backend; require non-ephemeral `local_signed_url_secret` in staging/production.
- `backend/app/core/email.py` — Add `ConsoleEmailProvider` (or `LocalLogEmailProvider`) for `development`/`test` when `RESEND_API_KEY` is empty, so email verification and password reset work locally without third-party credentials.
- `backend/app/models/user.py` — Add auth columns (`password_hash`, `email_verified`, `email_verified_at`, `failed_login_attempts`, `locked_until`, `password_changed_at`) and `server_default=text("gen_random_uuid()")` on `id`.
- `backend/app/models/__init__.py` — Export new `RefreshToken` and `AuthActionToken` models.
- **New:** `backend/app/models/refresh_token.py` — Hashed refresh token + rotation family tracking.
- **New:** `backend/app/models/auth_action_token.py` — Hashed single-use tokens for email verification and password reset.
- **New:** `backend/alembic/versions/0005_phase6_self_managed_auth.py` — Non-destructive migration altering `users` and creating `refresh_tokens` and `auth_action_tokens`.
- **New:** `backend/app/repositories/auth_token_repository.py` — CRUD/revocation queries for refresh tokens and action tokens.
- `backend/app/repositories/user_repository.py` — Add `get_by_email()`, `create_local_user_with_defaults()`, and login-attempt/verification helpers.
- `backend/app/schemas/auth.py` — Add schemas for `RegisterRequest`, `LoginRequest`, `TokenResponse`, `VerifyEmailRequest`, `ForgotPasswordRequest`, `ResetPasswordRequest`, `ChangePasswordRequest`.
- `backend/app/schemas/document.py` — Update `SignedDownloadUrlResponse.storage_backend` literal (`"local"` / `"local_dev"` / `"s3"`).
- `backend/app/schemas/settings.py` — Optionally add `password` or keep `confirmation == "DELETE MY ACCOUNT"` on `AccountDeleteRequest`.
- `backend/app/api/deps.py` — Update `get_jwt_verifier()` -> `get_jwt_service()`, `get_current_claims()`, `get_current_user()` (rejecting unverified/disabled/deleted users as configured, and removing JIT provisioning from external JWTs).
- `backend/app/api/v1/auth.py` — Add `/register`, `/login`, `/refresh`, `/logout`, `/logout-all`, `/verify-email`, `/resend-verification`, `/forgot-password`, `/reset-password`, `/change-password`.
- `backend/app/services/auth_service.py` — Implement registration, login, Argon2id verification, lockout, refresh rotation with reuse detection, logout/revocation, email verification, password reset.
- `backend/app/services/document_service.py` — Update `create_download_url()` `storage_backend` value and ensure `get_local_signed_content()` checks `doc.deleted_at is None`.
- `backend/app/services/settings_service.py` — Remove Supabase Admin API call in `delete_account()`; revoke all refresh tokens / action tokens; require persistent `_export_secret` in staging/production.
- `backend/app/main.py` — Add startup validation for required secrets in staging/production; ensure `Cookie` / `Authorization` headers work cleanly with CORS.

### Frontend
- `frontend/package.json` & `frontend/package-lock.json` — Remove `@supabase/supabase-js`.
- `frontend/src/lib/env.ts` — Remove `supabaseUrl`, `supabaseAnonKey`, `isSupabaseConfigured()`.
- **Delete:** `frontend/src/lib/supabase.ts`.
- **Delete (or repurpose):** `frontend/src/app/auth/callback/page.tsx` (no longer needed without Supabase OAuth).
- `frontend/src/lib/api-client.ts` — Replace `getAccessToken()` Supabase session lookup with in-memory access token store + automatic single-flight `/api/v1/auth/refresh` (with `credentials: "include"` for `HttpOnly` refresh cookie); add `authApi.register`, `login`, `refresh`, `logout`, `verifyEmail`, `forgotPassword`, `resetPassword`.
- `frontend/src/types/auth.ts` & `frontend/src/types/core.ts` — Add auth request/response types; update `SignedDownloadUrl.storage_backend`.
- `frontend/src/components/auth/AuthForm.tsx` — Call `authApi.login` / `authApi.register`, remove Supabase config warning and Google OAuth button (unless self-managed OAuth is explicitly requested), add "Forgot password?" link.
- **New (if password reset / email verification UI is included):** `frontend/src/app/forgot-password/page.tsx`, `frontend/src/app/reset-password/page.tsx`, `frontend/src/app/verify-email/page.tsx`.
- `frontend/src/app/(protected)/layout.tsx` — Replace `supabase.auth.getSession()` with `authApi.refresh()` / `authApi.getMe()`; replace `supabase.auth.signOut()` with `authApi.logout()`.
- `frontend/src/app/(protected)/settings/page.tsx` — Remove `getSupabaseClient()` / `supabase.auth.signOut()` in `handleDeleteAccount()`; clear in-memory token + caches and redirect to `/login`.

### Infrastructure, Config, Tests & Docs
- `.env.example` — Remove `SUPABASE_*` and `NEXT_PUBLIC_SUPABASE_*`; add `JWT_SECRET_KEY`, `STORAGE_BACKEND=local`, `LOCAL_SIGNED_URL_SECRET`, `FRONTEND_BASE_URL`, `COOKIE_SECURE`, `EMAIL_PROVIDER`.
- `docker-compose.yml` — Mount a shared named volume (e.g., `lifeos_storage:/app/.local_storage`) on both `backend` and `worker`.
- `backend/tests/conftest.py`, `test_auth.py`, `test_documents.py`, `test_extractions_and_worker.py`, `test_phase5_privacy_and_e2e.py` — Replace Supabase test settings/tokens with self-managed `JWTService` tokens and add tests for registration, login, refresh rotation, revocation, lockout, verification, and password reset.
- `frontend/src/__tests__/auth.test.tsx`, `protected-layout.test.tsx`, `calendar-and-notifications.test.tsx` — Remove `@/lib/supabase` mocks and test self-managed auth client/flows.
- `README.md` & `docs/*.md` — Update architecture/setup/API/security docs to reflect self-managed auth and storage.

---

## 3. Proposed Authentication Architecture

### 3.1 Password Hashing & Policy
- **Algorithm:** **Argon2id** via `argon2-cffi` (`PasswordHasher` with OWASP-recommended parameters: `time_cost=2` or `3`, `memory_cost=65536` [64 MiB], `parallelism=1` or `2`).
- **Automatic Rehash:** On successful login, call `ph.check_needs_rehash(user.password_hash)` and transparently upgrade the hash in DB if parameters increase.
- **Policy:** Minimum 8 characters (matching existing `AuthForm.tsx` `minLength={8}`), maximum 128 characters (preventing DoS on hashing).

### 3.2 Token & Session Design (Compatible with Existing Frontend & PWA)
- **Access Token (JWT):**
  - Signed with `HS256` using `JWT_SECRET_KEY` (minimum 32-byte secret; `EdDSA`/`RS256` also supported via `pyjwt[crypto]`).
  - Short-lived: **15 minutes** (`ACCESS_TOKEN_EXPIRE_MINUTES=15`).
  - Claims: `sub` (user UUID), `email`, `type="access"`, `iss="lifeos-api"`, `aud="lifeos-web"`, `iat`, `exp`, `jti` (UUID).
  - **Storage on Frontend:** Stored **in memory only** (module-level variable in `api-client.ts`, never `localStorage` to avoid XSS token theft) and sent as `Authorization: Bearer <token>`. This preserves full compatibility with `frontend/public/sw.js` (which bypasses caching whenever `request.headers.has("Authorization")`) and `settingsApi.downloadExportBlob()`.
- **Refresh Token (Opaque + `HttpOnly` Cookie):**
  - High-entropy random token (`secrets.token_urlsafe(48)`).
  - Stored in PostgreSQL (`refresh_tokens` table) as **HMAC-SHA256 / SHA-256 hash** (`token_hash`), never plaintext.
  - Delivered to the browser via an **`HttpOnly`, `SameSite=Lax`, `Path=/api/v1/auth`** cookie (`Secure=True` in staging/production when HTTPS is used).
  - Lifetime: **7–14 days** (`REFRESH_TOKEN_EXPIRE_DAYS=7` or `14`).
  - **Rotation & Reuse Detection:** Every `POST /api/v1/auth/refresh` revokes the presented token (`revoked_at = now()`, `replaced_by_id = new_id`) and issues a new refresh token in the same `family_id`. If an already-revoked token is replayed, **all active tokens in that `family_id` are immediately revoked** and `401` is returned.
  - **Page Reload / PWA Re-open:** On mount in `(protected)/layout.tsx` (or on `401` from any API call), `api-client.ts` performs a single-flight `POST /api/v1/auth/refresh` with `credentials: "include"` to obtain a fresh in-memory access token.

### 3.3 Endpoints
| Endpoint | Method | Purpose | Auth Required |
|---|---|---|---|
| `/api/v1/auth/register` | `POST` | Create `User` + `UserPreference` (`INR`, `Asia/Kolkata`, `DD/MM/YYYY`), hash password, send verification email (or auto-verify in dev if configured). | No |
| `/api/v1/auth/login` | `POST` | Verify email + Argon2id password, check `is_active`/`deleted_at`/lockout, issue access JWT + `HttpOnly` refresh cookie, record `user.login` audit log. | No |
| `/api/v1/auth/refresh` | `POST` | Validate `HttpOnly` refresh cookie, rotate token, return new access JWT + new refresh cookie. | Refresh Cookie |
| `/api/v1/auth/logout` | `POST` | Revoke current refresh token, clear refresh cookie, record `user.logout` audit log. | Bearer or Cookie |
| `/api/v1/auth/logout-all` | `POST` | Revoke all active refresh tokens for `current_user.id`. | Bearer |
| `/api/v1/auth/verify-email` | `POST` | Validate single-use hashed token from `auth_action_tokens`, mark `users.email_verified = True`. | No |
| `/api/v1/auth/resend-verification` | `POST` | Rate-limited resend of verification email (always returns `202`/`200` to prevent email enumeration). | No / Bearer |
| `/api/v1/auth/forgot-password` | `POST` | Rate-limited; creates hashed reset token in `auth_action_tokens` and sends email (uniform generic response to prevent enumeration). | No |
| `/api/v1/auth/reset-password` | `POST` | Validates reset token, updates `password_hash`, sets `password_changed_at`, revokes **all** refresh tokens for the user. | No |
| `/api/v1/auth/change-password` | `POST` | Verifies current password, updates `password_hash`, revokes other refresh tokens. | Bearer |
| `/api/v1/auth/me` | `GET`, `PATCH` | Preserved unchanged in contract (`UserProfileRead`). | Bearer |

### 3.4 Rate Limiting & Brute-Force Protection
- Reuse and extend `SlidingWindowRateLimiter` (`backend/app/core/rate_limit.py`) for `/register`, `/login`, `/refresh`, `/forgot-password`, and `/resend-verification` (keyed by client IP and normalized email).
- Account-level lockout on `users`: increment `failed_login_attempts` on bad password; after 5 consecutive failures, set `locked_until = now() + 15 minutes` (reset to `0` on successful login).
- **Note:** `SlidingWindowRateLimiter` is in-memory per-process; if running multiple Uvicorn workers, either keep single-worker or document moving rate-limit counters to PostgreSQL/Redis later.

---

## 4. Proposed Private Storage Architecture

- **Promote `LocalDevStorageClient` -> `LocalFilesystemStorageClient`:**
  - `backend/app/core/storage.py` already implements path-traversal-safe storage (`Path.resolve()` + `is_relative_to()`), HMAC-SHA256 signed URLs (`/api/v1/documents/{id}/content?expires=...&sig=...`), `delete_object`, and `delete_user_prefix`.
  - Remove the `settings.environment in {"development", "test"}` restriction so `STORAGE_BACKEND=local` works in `staging` and `production`.
  - Retain the `StorageClient` `Protocol` so an `S3StorageClient` (e.g., MinIO/S3/R2) can be plugged in later via `STORAGE_BACKEND=s3` without touching `DocumentService` or `document_pipeline.py`.
- **Key Layout & Existing Files:**
  - Keep `build_storage_key(user_id, doc_id, canonical_ext)` (`{user_id}/{doc_id}.{ext}`). Existing files in `.local_storage` remain 100% compatible.
- **Hardening Required:**
  1. **Persistent Signing Secret:** Require `LOCAL_SIGNED_URL_SECRET` (min 32 chars) in `staging`/`production` at startup instead of falling back to `_EPHEMERAL_LOCAL_SECRET` / `_EPHEMERAL_EXPORT_SECRET` (which break across restarts or multiple workers).
  2. **Soft-Delete Enforcement:** In `DocumentService.get_local_signed_content()`, verify `doc.deleted_at is None` (currently `get_by_id_unscoped` does not check `deleted_at`, meaning a pre-signed URL could still serve a soft-deleted document until expiry if the file delete was queued).
  3. **Shared Docker Volume:** Mount `lifeos_storage:/app/.local_storage` in both `backend` and `worker` services in `docker-compose.yml` so background OCR/extraction and `delete_storage_object` jobs access the same files.
  4. **Streaming / FileResponse:** Consider `FileResponse` or chunked streaming for large files in `get_local_signed_content` (currently reads full bytes into memory, bounded by `max_upload_size_bytes=10MB`).

---

## 5. Database Migration Requirements

Create a single additive Alembic migration `0005_phase6_self_managed_auth` (`down_revision = "0004_phase4_calendar_notify"`). **No tables are dropped or recreated.**

1. **`users` table (`ALTER TABLE`):**
   - `id`: add `server_default=sa.text("gen_random_uuid()")` (existing rows keep their UUIDs).
   - `password_hash`: `Text`, `nullable=True` (nullable so any existing Supabase-provisioned user rows remain valid until they set a password via reset flow).
   - `email_verified`: `Boolean`, `nullable=False`, `server_default="false"`.
   - `email_verified_at`: `DateTime(timezone=True)`, `nullable=True`.
   - `failed_login_attempts`: `Integer`, `nullable=False`, `server_default="0"`.
   - `locked_until`: `DateTime(timezone=True)`, `nullable=True`.
   - `password_changed_at`: `DateTime(timezone=True)`, `nullable=True`.
2. **`refresh_tokens` table (`CREATE TABLE`):**
   - `id` (UUID PK, `gen_random_uuid()`), `user_id` (UUID FK -> `users.id` `ON DELETE CASCADE`, indexed), `token_hash` (`String(128)`, unique), `family_id` (UUID, indexed), `expires_at` (`DateTime(timezone=True)`), `revoked_at` (`DateTime(timezone=True)`, nullable), `replaced_by_id` (UUID, nullable), `ip_address` (`INET`, nullable), `user_agent` (`Text`, nullable), `created_at` (`DateTime(timezone=True)`).
3. **`auth_action_tokens` table (`CREATE TABLE`):**
   - `id` (UUID PK, `gen_random_uuid()`), `user_id` (UUID FK -> `users.id` `ON DELETE CASCADE`, indexed), `token_type` (`String(32)` — `'email_verify' | 'password_reset'`), `token_hash` (`String(128)`, unique), `expires_at` (`DateTime(timezone=True)`), `used_at` (`DateTime(timezone=True)`, nullable), `created_at` (`DateTime(timezone=True)`).

---

## 6. Security Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| **Ephemeral signing secrets** (`_EPHEMERAL_LOCAL_SECRET`, `_EPHEMERAL_EXPORT_SECRET`) | Signed document/export URLs fail after restart or across workers. | Fail fast at app startup in `staging`/`production` if `JWT_SECRET_KEY` or `LOCAL_SIGNED_URL_SECRET` is unset or `< 32` chars. |
| **CSRF on cookie-based `/auth/refresh` & `/auth/logout`** | Cross-site requests could trigger token refresh or logout. | Set `SameSite=Lax`, `HttpOnly`, `Path=/api/v1/auth`; validate `Origin`/`Referer` header against `CORS_ORIGINS` on cookie-authenticated endpoints. |
| **Refresh token replay / theft** | Stolen refresh token grants persistent access. | Store only SHA-256/HMAC hash in DB; rotate on every use; revoke entire `family_id` on reuse detection. |
| **Email enumeration on register/forgot-password** | Attackers discover registered emails. | Return generic `202`/`200` on `forgot-password` and `resend-verification`; return generic `401 Invalid email or password` on login (even for unverified or locked accounts where appropriate, or clear non-enumerating message). |
| **Account deletion without recent auth** | Compromised long-lived session deletes account. | Keep `ACCOUNT_DELETE_MAX_AUTH_AGE_SECONDS` check on access token `iat` **and** consider requiring current password in `AccountDeleteRequest` for password-authenticated accounts. |
| **Docker `backend` / `worker` storage split** | Worker fails to OCR/extract or delete files stored by backend. | Mount shared named volume in `docker-compose.yml` for both `backend` and `worker`. |
| **Proxy IP spoofing in rate limiter** | `request.client.host` sees reverse proxy IP instead of client IP. | Document trusted-proxy configuration (`--proxy-headers` / `X-Forwarded-For` handling) for production deployments behind Nginx/Caddy/Traefik. |

---

## 7. Dependency Additions & Removals

- **Backend (`backend/pyproject.toml`):**
  - **Add:** `argon2-cffi>=23.1.0,<24.0.0`
  - **Keep:** `pyjwt[crypto]>=2.10.0,<3.0.0`, `email-validator>=2.2.0,<3.0.0`, `httpx>=0.28.0,<1.0.0` (still used by Resend & LLM providers).
- **Frontend (`frontend/package.json`):**
  - **Remove:** `@supabase/supabase-js`
  - **Add:** None required (native `fetch` + React state/context handle all auth calls).

---

## 8. Backward-Compatibility Considerations

1. **Existing `users` rows from Supabase Auth:** Users provisioned before migration have `users.id`, `users.email`, and all owned records, but `password_hash = NULL`. They can reclaim their account via `/forgot-password` (which sets `password_hash` and `email_verified=True` upon token confirmation) without losing any tasks, bills, documents, or events.
2. **Existing local files in `.local_storage/`:** Because `build_storage_key` (`{user_id}/{doc_id}.{ext}`) is unchanged, all existing local files remain readable immediately.
3. **API Contracts:** `GET /api/v1/auth/me`, `PATCH /api/v1/auth/me`, and all domain endpoints (`/tasks`, `/reminders`, `/bills`, `/documents`, `/events`, `/calendar`, `/notifications`, `/settings`) preserve their exact request/response schemas, except `SignedDownloadUrlResponse.storage_backend` (where frontend `resolveSignedUrl()` only inspects `signed.url`, not `storage_backend`).
4. **Google OAuth Removal:** `AuthForm.tsx` currently renders a "Continue with Google" button via Supabase OAuth. Removing Supabase removes this OAuth flow unless a standalone OIDC/Authlib integration is explicitly desired later.

---

## 9. Ordered Implementation Phases

1. **Phase 1 — Backend Config, Security Primitives & Additive DB Migration**
   - Add `argon2-cffi`; update `config.py` and `.env.example`; implement `PasswordHasher` and `JWTService` in `security.py`; add `RefreshToken` and `AuthActionToken` models; create and apply Alembic migration `0005_phase6_self_managed_auth`.
2. **Phase 2 — Backend Auth Endpoints, Rate Limiting & Email Fallback**
   - Add `ConsoleEmailProvider` in `email.py`; implement `AuthService` and `auth.py` routes (`/register`, `/login`, `/refresh`, `/logout`, `/logout-all`, `/verify-email`, `/resend-verification`, `/forgot-password`, `/reset-password`, `/change-password`); update `deps.py` to verify self-managed JWTs.
3. **Phase 3 — Private Filesystem Storage & Account Deletion Cleanup**
   - Promote `LocalFilesystemStorageClient` for all environments in `storage.py`; remove `SupabaseStorageClient` and `settings_service.py` Supabase Admin API call; enforce `deleted_at is None` in `get_local_signed_content()`; add shared volume in `docker-compose.yml`.
4. **Phase 4 — Frontend Auth & Session Migration**
   - Remove `@supabase/supabase-js`, `lib/supabase.ts`, and `auth/callback/page.tsx`; update `api-client.ts` (in-memory token + `/auth/refresh` cookie flow), `AuthForm.tsx`, `(protected)/layout.tsx`, and `settings/page.tsx`; add forgot/reset-password and email-verification pages if enabled.
5. **Phase 5 — Test Suite, CI & Documentation Updates**
   - Update backend & frontend tests to remove Supabase mocks/helpers and cover all new auth/storage flows; update `README.md` and `docs/*.md`.

---

## 10. Test Plan & Acceptance Criteria

### Test Plan
- **Backend (`pytest -v`):**
  - Auth: register (creates `User` + `UserPreference` with `INR`/`Asia/Kolkata`/`DD/MM/YYYY`), duplicate email rejected, login success/failure, Argon2id verification, account lockout after 5 failures, refresh rotation, refresh reuse detection (revokes family), logout/logout-all revocation, email verification, forgot/reset password revoking all sessions.
  - Storage & Privacy: upload/download/signed URL/delete with `LocalFilesystemStorageClient` under `environment="production"`; soft-deleted document rejected by `/content`; `delete_account` purges `.local_storage/{user_id}`, `.local_exports/{user_id}`, and all `refresh_tokens`/`auth_action_tokens`.
  - Migrations: `alembic upgrade head` on existing Phase 1–5 schema preserves existing `users` and child rows.
- **Frontend (`npm run lint && npm run typecheck && npm test && npm run build`):**
  - `AuthForm` sign-in/sign-up/error states without Supabase.
  - `ProtectedLayout` silent refresh on mount, redirect to `/login` on 401, sign-out clears in-memory token and SW caches.
  - `SettingsPage` account deletion flow without Supabase.
- **Local Integration (`docker compose up --build`):**
  - Boot `postgres`, `backend`, `worker`, and `frontend` with **zero** `SUPABASE_*` variables set; verify registration, login, document upload -> worker OCR/extraction -> signed URL view -> data export -> account deletion.

### Acceptance Criteria
- Zero runtime or build-time references to `supabase` in `backend/`, `frontend/`, `docker-compose.yml`, or `.env.example`.
- `npm run build`, `npm test`, `ruff check`, and `pytest` all pass without any third-party auth or storage credentials.
- Existing PostgreSQL data and `.local_storage` files are preserved across migration.
