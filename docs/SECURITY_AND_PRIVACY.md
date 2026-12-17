# LifeOS — Security and Privacy Architecture

**Version:** 1.0 (Phase 0)  
**Compliance Alignment:** Principle of Least Privilege, Data Minimization, GDPR & India DPDP Act readiness

---

## 1. Threat Model & Foundational Controls

| Threat / Risk | Mitigation in LifeOS |
|---|---|
| **Cross-User Data Access (IDOR)** | Every query filters by `user_id = current_user.id` derived strictly from verified JWT `sub`; accessing another user's ID returns `404 Not Found`. |
| **Public Exposure of Private Documents** | Supabase Storage bucket `user-documents` is strictly **private**. Access only via backend-generated signed URLs with **120-second TTL**. |
| **Malicious File Upload** | Server-side MIME + magic-byte validation, 10 MB cap, sanitized filenames, no server-side execution of uploaded files. |
| **Prompt Injection via Documents** | Untrusted text wrapped in XML delimiters, zero LLM tool/DB access, strict Pydantic JSON output validation, mandatory human review before record creation. |
| **Brute Force / API Abuse** | Per-IP and per-user rate limiting on API endpoints (especially auth, upload, and AI extraction triggers). |
| **Credential / Secret Leakage** | All secrets (`SUPABASE_SERVICE_ROLE_KEY`, `LLM_API_KEY`, `VAPID_PRIVATE_KEY`, `RESEND_API_KEY`) loaded from environment variables; never committed to Git or exposed to `NEXT_PUBLIC_*`. |

---

## 2. Authentication & Authorization

- **Authentication:** Managed by Supabase Auth (bcrypt/argon2 password hashing, email verification, PKCE OAuth flow).
- **JWT Verification:** FastAPI validates incoming `Authorization: Bearer <token>` against Supabase JWT secret / JWKS, checking `exp`, `aud`, and `sub`.
- **Role & Permission Boundaries:**
  - MVP defines `role = 'user'` for all standard accounts.
  - Admin/service operations are never exposed over public user endpoints.
  - Background worker uses a privileged DB connection but processes jobs scoped strictly to the `user_id` recorded on the job/document.
- **Database Defense-in-Depth:** Enable PostgreSQL Row-Level Security (RLS) on all user tables in Supabase so direct `anon` key requests cannot read or mutate any user rows.

---

## 3. Private Document Storage & Signed Access

1. **Bucket Policy:** `user-documents` bucket has public access **disabled** (when Supabase Storage is unconfigured in `development`/`test`, `LocalDevStorageClient` stores files outside public static paths and serves them only via HMAC-SHA256 time-limited tokens).
2. **Storage Key Convention:** `{user_id}/{document_id}/original.{ext}` (UUID-based path prevents collisions and path traversal).
3. **Signed URLs:** `GET /api/v1/documents/{id}/download-url` verifies ownership in PostgreSQL first, logs `document.download_url_issued` in `audit_logs`, and returns a signed URL expiring in **120 seconds**.
4. **Data Minimization:** LifeOS does not require Aadhaar, PAN, passport numbers, or bank account credentials. Users are advised not to upload unnecessary sensitive government IDs unless they choose to store them in their private vault.

---

## 4. Input Validation, Rate Limiting & Headers

- **Input Validation:** Pydantic v2 schemas enforce strict types, string lengths, enum values, positive monetary amounts, and valid IANA timezones.
- **Rate Limiting (MVP):** Sliding-window rate limiting (`core/rate_limit.py`) on sensitive write/subscription endpoints (`events`, `push-subscriptions`).
- **Notification Privacy:** Email templates escape all dynamic strings (`html.escape`); notifications never include raw document text, policy numbers, or subscription keys in logs.
- **Security Headers:** Strict CORS allowlist (frontend origin only), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and HTTPS-only in production.

---

## 5. Encryption, Secrets & Audit Logging

- **In Transit:** TLS 1.2+ enforced for all client ↔ Vercel ↔ FastAPI ↔ Supabase ↔ LLM/Email connections.
- **At Rest:** PostgreSQL storage and Supabase Storage objects encrypted at rest (AES-256 managed by cloud provider).
- **Secret Management:** `.env` locally (gitignored); platform-encrypted environment variables in Vercel / Render / Fly.io.
- **Audit Logging (`audit_logs`):** Recorded for sensitive operations:
  - `user.provisioned`, `user.logout`
  - `document.uploaded`, `document.download_url_issued`, `document.deleted`
  - `extraction.confirmed`, `extraction.rejected`
  - `settings.exported`, `account.deleted`
  - *Note:* Audit logs store metadata/IDs only—never raw document text, passwords, or JWTs.

---

## 6. Data Export & Account Deletion

- **Data Export (`POST /api/v1/settings/export`):** Generates a temporary JSON or ZIP export (including `manifest.json`, `data.json`, and uploaded documents, excluding push subscription secrets `p256dh_key`/`auth_key`) served via an owner-bound HMAC-signed URL (`300s` TTL) with automatic expired-file cleanup.
- **Account Deletion (`DELETE /api/v1/settings/account`):**
  1. Requires explicit confirmation payload (`"DELETE MY ACCOUNT"`) and recent authentication (`ACCOUNT_DELETE_MAX_AUTH_AGE_SECONDS`, default `1800s`).
  2. Purges all objects under `{user_id}/` in private storage first (aborting if storage deletion fails so partial deletion is never reported).
  3. Cleans up temporary export files for the user.
  4. Deletes the user from Supabase Auth via Admin API when `SUPABASE_SERVICE_ROLE_KEY` is configured.
  5. Anonymizes `audit_logs` (`user_id = NULL`, `ip_address = NULL`, `user_agent = NULL`) and records an anonymized `account.deleted` event.
  6. Hard-deletes the `users` row (cascading to all owned DB tables).
