# LifeOS — Solo-Developer Implementation Roadmap

**Version:** 1.0 (Phase 0)  
**Target Team:** 1 Solo Full-Stack Developer (with AI coding assistant support)  
**Estimated MVP Timeline:** ~8–10 Weeks (part-time/focused solo pace: ~15–25 hrs/week)

---

## 1. Phase Breakdown

```mermaid
flowchart LR
    P1["Phase 1: Repo & Auth Foundation (Wk 1-2)"] --> P2["Phase 2: Core CRUD - Bills, Tasks, Events (Wk 3-4)"]
    P2 --> P3["Phase 3: Document Vault & AI Pipeline (Wk 5-6)"]
    P3 --> P4["Phase 4: Dashboard, Calendar & Notifications (Wk 7-8)"]
    P4 --> P5["Phase 5: Settings, PWA, Hardening & Beta Launch (Wk 9-10)"]
```

---

### Phase 1: Repository, Infrastructure & Auth Foundation (Weeks 1–2)
**Goal:** Runnable local & CI skeleton with end-to-end authentication.
- Monorepo setup (`frontend/`, `backend/`, `docker-compose.yml`, `.env.example`, GitHub Actions CI).
- FastAPI app skeleton, `/health`, `/ready`, Pydantic settings, SQLAlchemy async + Alembic initial migration (`users`, `user_preferences`, `audit_logs`).
- Supabase project setup (Auth + Postgres + Private Storage bucket).
- Next.js + Tailwind CSS setup with Supabase Auth login/signup/Google OAuth + protected route shell.
- `GET/PATCH /api/v1/auth/me` with auto-provisioning.
- **Exit Criteria:** User can sign up, log in, and see their authenticated profile from FastAPI.

### Phase 2: Core Operations — Tasks, Reminders & Bills (Weeks 3–4)
**Goal:** LifeOS is already useful manually without AI.
- Alembic migrations & CRUD APIs for `tasks`, `reminders`, `bills`, `bill_payments`.
- Recurring bill `next_due_date` advancement logic with month-end edge-case tests.
- Clean, minimal UI pages for Bills & Subscriptions and Tasks & Reminders.
- **Exit Criteria:** User can create bills, log payments, manage tasks, and schedule reminders.

### Phase 3: Personal Document Vault & AI Extraction Pipeline (Weeks 5–6)
**Goal:** Secure document storage + human-in-the-loop AI extraction.
- Alembic migrations for `documents`, `document_extractions`, `background_jobs`.
- Private upload validation (MIME + magic bytes + 10 MB limit) + 120s signed download URLs.
- Background worker runner (`FOR UPDATE SKIP LOCKED`) + `pdfplumber` / OCR + `LLMProvider` (`GeminiProvider` + `MockProvider`).
- Extraction review UI (side-by-side preview + editable confirmation form → creates Bill/Event/Reminder).
- **Exit Criteria:** Uploading a bill PDF/image produces a `pending_review` extraction; confirming creates a Bill; disabling AI still allows full manual vault usage.

### Phase 4: Dashboard, Calendar & Notifications (Weeks 7–8) — Complete
**Goal:** Proactive daily command center and timely alerts.
- `GET /api/v1/dashboard/summary` answering the 4 core questions.
- `events` CRUD + unified `GET /api/v1/calendar/feed` + responsive Calendar view.
- Worker reminder scheduler + in-app `notifications` center + Resend email dispatch + `pywebpush` Web Push subscriptions.
- **Exit Criteria:** Due reminders trigger in-app, email, and Web Push notifications without duplicates.

### Phase 5: Settings, Privacy, PWA & Beta Hardening (Weeks 9–10) — Complete
**Goal:** Production readiness, privacy compliance, and polish.
- User settings UI (`INR`/currency, `Asia/Kolkata`/timezone, `DD/MM/YYYY`, notification/AI toggles).
- Data export (`POST /api/v1/settings/export`) and full account deletion (`DELETE /api/v1/settings/account`).
- PWA manifest, app icons, Service Worker (installability + Web Push handler).
- Rate limiting, security header audit, E2E test suite, deployment to Vercel + Render/Fly.io.
- **Exit Criteria:** All MVP acceptance criteria met; deployed to staging/production for initial beta users.

---

## 2. Realistic Solo-Developer Estimate Summary

| Phase | Effort Estimate | Key Risk Buffer |
|---|---|---|
| Phase 1: Foundation & Auth | 20–25 hrs | Supabase JWT/OAuth redirect config |
| Phase 2: Bills & Tasks | 25–30 hrs | Recurring date edge cases, clean UI |
| Phase 3: Vault & AI Pipeline | 30–35 hrs | OCR quality on Indian utility bills/receipts |
| Phase 4: Dashboard, Calendar & Push | 25–30 hrs | Web Push browser quirks, timezone math |
| Phase 5: Settings, PWA & Launch | 20–25 hrs | Account deletion cascade + E2E testing |
| **Total MVP** | **120–145 hrs (~8–10 wks)** | Assumes ~15 hrs/week focused work |
