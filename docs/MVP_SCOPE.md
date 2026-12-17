# LifeOS — MVP Scope & Feature Boundaries

**Version:** 1.0 (Phase 0)  
**Guiding Principle:** Build the smallest, cleanest, most reliable product that delivers *"Your life. Organised. Automatically."* for one solo developer to ship and maintain.

---

## 1. Essential MVP Functionality (In Scope for v1.0)

| Area | Included in MVP v1.0 | Rationale |
|---|---|---|
| **Auth & Profile** | Email/password sign-up & login, Google OAuth, password reset, profile name/avatar | Core multi-user SaaS isolation |
| **Dashboard** | Today's attention items, due-soon bills (7d) with total, pending AI reviews, expiring docs (30d), recent activity | Immediate daily value on first screen |
| **Tasks & Reminders** | Task CRUD, priorities, categories, due dates, standalone & linked reminders, snooze/dismiss | Core personal operations backbone |
| **Bills & Subscriptions** | One-time & recurring bills (`weekly`, `monthly`, `quarterly`, `yearly`), payment logging, auto-advance `next_due_date` | Primary pain point for working professionals & students |
| **Document Vault** | Private upload (PDF, JPEG, PNG, WebP up to 10 MB), categorization, expiry date, search/filter, 120s signed URL preview/download | Essential input for AI & record keeping |
| **AI Extraction Pipeline** | Async text/OCR + LLM structured extraction for bills, receipts, warranties, insurance; confidence indicators; mandatory user review/confirm/reject; manual fallback | Core differentiator with safe human-in-the-loop guardrails |
| **Calendar & Events** | Unified calendar feed (bills + tasks + doc expiries + events), custom event CRUD | Answers *"What's coming up?"* chronologically |
| **Notifications** | In-app notification center, email reminders, Web Push (PWA) opt-in | Ensures deadlines are not missed |
| **Settings & Privacy** | Currency (`INR` default), timezone (`Asia/Kolkata` default), date format (`DD/MM/YYYY`), notification toggles, JSON data export, account deletion | Regional fit + GDPR/DPDP-aligned privacy controls |
| **PWA** | Web App Manifest + Service Worker for installability, Web Push reception, and offline app shell | Mobile-friendly experience without native app overhead |

---

## 2. Explicitly Deferred (Out of Scope for MVP v1.0)

These features are **not** implemented in MVP v1.0, though the architecture avoids blocking them later:

| Future Feature | Target Phase | Why Deferred from MVP | Architectural Foundation Kept in MVP |
|---|---|---|---|
| **Shared Household / Multi-User Workspaces** | v2.0 | Adds complex RBAC, invitations, conflict resolution, and billing splits | `user_id` ownership column on all tables; `role` column on `users` |
| **Email & Calendar Sync (Gmail / Google Calendar)** | v2.0 | OAuth verification, webhook maintenance, spam/noise filtering, high solo-dev support burden | `events` table and `documents` pipeline accept external sources later |
| **Conversational AI Assistant / Chat** | v2.0 | High token cost, hallucination risk, distracts from core structured workflows | `LLMProvider` abstraction can add chat endpoints later |
| **Voice-Based Capture** | v2.1 | Speech-to-text pipeline + noisy-environment UX tuning | Same structured extraction schema can consume transcripts later |
| **Automated Personal Workflows (If-This-Then-That)** | v2.5 | Rule engine complexity and debugging overhead | `background_jobs` table provides async execution primitive |
| **Native Android & iOS Apps** | v3.0 | Separate codebases/app-store review cycles | REST API + JWT auth + PWA covers mobile initially |
| **Bank / UPI Auto-Fetch or Payment Initiation** | Never in MVP / Regulated | Regulatory/compliance (RBI/Account Aggregator), high security liability | Manual payment logging + receipt upload only |
| **Multi-Page Document Splitting / Batch ZIP Upload** | v1.5 | Edge-case heavy UI/processing | Single-file upload with clean retry flow in MVP |

---

## 3. Unnecessary MVP Features Avoided (Scope Discipline)

To protect solo-developer velocity, the following "nice-to-have" traps are intentionally excluded from MVP:
1. **Custom Tagging Taxonomy Builder:** Use a clean, fixed set of categories + free-text search instead of nested folders and tag hierarchies.
2. **Rich Analytics / Budgeting Charts:** Show simple upcoming-due totals and monthly recurring totals rather than full expense-tracking pie charts (LifeOS is an operations platform, not a full accounting app).
3. **Full Offline-First CRDT Sync:** PWA provides an installable shell + Web Push + cached read-only view, not complex bi-directional offline conflict resolution.
4. **Admin Backoffice UI:** Use Supabase Dashboard + SQL/logs + health endpoints instead of building an internal admin portal.
5. **Microservices / Separate API Gateway:** Single FastAPI modular monolith + single worker process.

---

## 4. MVP Definition of Done

MVP v1.0 is considered ready for initial beta users when:
- All 9 MVP modules pass unit, integration, and critical-path E2E tests.
- End-to-end document upload → extraction → review → confirmation works for PDFs and images, and gracefully degrades to manual entry when AI is disabled.
- All user data is strictly isolated (`user_id` enforced on every query and storage path).
- Email and Web Push reminders fire reliably on schedule.
- Data export and account deletion work end-to-end.
- Deployed via Docker/PaaS with automated CI checks and environment-based secrets.
