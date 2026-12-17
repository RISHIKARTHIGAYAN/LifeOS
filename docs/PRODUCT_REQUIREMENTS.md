# LifeOS — Product Requirements Document (PRD)

**Version:** 1.0 (Phase 0)  
**Status:** Draft for Implementation  
**Target Release:** MVP v1.0 (Responsive Web App + PWA)  
**Default Locale / Currency:** `en-IN` / `INR (₹)` (Internationally Extensible)

---

## 1. Product Vision & Promise

**LifeOS** is an AI-powered personal operations platform designed to help individuals organise and manage important everyday responsibilities from a single, calm, structured workspace.

> **Central Promise:** *"Your life. Organised. Automatically."*

Everyday life generates fragmented administrative overhead across emails, PDFs, paper receipts, messaging apps, and mental checklists. LifeOS consolidates:
- Bills and payment deadlines
- Subscriptions and recurring expenses
- Personal documents, warranties, and insurance policies
- Appointments and important dates
- Tasks, follow-ups, and reminders

### Core Design Tenets
1. **Human-in-the-Loop AI:** AI extracts dates, amounts, vendors, and suggested reminders from uploaded documents, but **users must review and confirm** extracted data before consequential records (bills, reminders, events) are created.
2. **Useful Without AI:** Every core workflow (adding bills, tasks, reminders, events, and storing documents) must work reliably even when AI services are offline, rate-limited, or disabled by the user.
3. **Calm, Non-Admin UX:** The interface must feel like a modern personal companion—never a cluttered enterprise admin panel.
4. **Privacy-First by Default:** Personal documents and financial metadata are strictly isolated per user and never exposed via public URLs.

---

## 2. Target Users & Localization

### 2.1 Primary Personas (MVP)
| Persona | Key Pain Points | Primary LifeOS Value |
|---|---|---|
| **Working Professionals** | Multiple utility bills, credit card due dates, OTT/SaaS subscriptions, rent/maintenance, tax/insurance PDFs | Unified upcoming-due dashboard, automated bill extraction from PDFs/receipts, timely reminders |
| **College Students** | Hostel/tuition deadlines, laptop/gadget warranties, shared/personal subscriptions, assignment/exam/appointment dates | Lightweight task + reminder capture, warranty & receipt vault |
| **Young Families** | Household utility bills, school/medical appointments, insurance renewals, appliance warranties | Centralised document vault with expiry tracking and renewal alerts |
| **Multi-Responsibility Individuals** | Context switching across notes, calendars, folders, and banking reminders | One-screen answer to *"What needs my attention today?"* |

### 2.2 Localization & Regional Readiness
- **Initial Default Market:** India (`en-IN`, `INR` / `₹`, `Asia/Kolkata` IST, `DD/MM/YYYY` date display).
- **International Extensibility:**
  - All monetary values stored with explicit ISO 4217 `currency_code` (`INR`, `USD`, `EUR`, `GBP`, etc.).
  - All timestamps stored in UTC (`TIMESTAMPTZ`) and rendered in the user's configured IANA timezone.
  - Date formatting (`DD/MM/YYYY`, `MM/DD/YYYY`, `YYYY-MM-DD`) and locale preferences stored per user.

---

## 3. Dashboard Experience Principles

The main dashboard must immediately answer four questions without requiring navigation:
1. **What requires my attention today?** (Overdue items, due-today bills, today's tasks/appointments)
2. **What is due soon?** (Next 7 days of bills, renewals, and deadlines with total upcoming amount in user's currency)
3. **What upcoming responsibilities should I know about?** (Pending AI extraction reviews, expiring warranties/documents in the next 30 days)
4. **What information have I recently added?** (Recent documents, recently created bills/tasks)

---

## 4. MVP Module Requirements

Below are the detailed requirements for all **9 MVP modules**.

---

### Module 1: Authentication and User Profiles

- **Purpose:** Provide secure user registration, login, session management, and basic profile identity.
- **User Stories:**
  - As a new user, I can sign up with email/password or Google OAuth so my personal data is protected.
  - As a returning user, I can log in and stay authenticated across browser refreshes on web and PWA.
  - As a user, I can update my display name and view my account email.
  - As a user, I can sign out from my current session.
- **Functional Requirements:**
  - Email/password sign-up, login, password reset, and email verification via Supabase Auth.
  - Optional Google OAuth sign-in.
  - Automatic provisioning of `users` and `user_preferences` rows on first authenticated API call (or auth webhook/trigger).
  - Profile view and edit (`full_name`, `avatar_url`).
- **API Requirements:** `GET /api/v1/auth/me`, `PATCH /api/v1/auth/me`, `POST /api/v1/auth/logout` (client-side Supabase signOut + optional server audit log).
- **Database Entities:** `users`, `user_preferences`, `audit_logs`.
- **Validation Rules:**
  - `email`: valid RFC 5322 format, max 255 chars, unique.
  - `full_name`: 1–120 chars, trimmed, no control characters.
  - Password (enforced by Supabase Auth): minimum 8 characters.
- **Error Cases:**
  - `401 Unauthorized`: Missing, expired, or invalid JWT.
  - `403 Forbidden`: Deactivated or soft-deleted user account.
  - `422 Unprocessable Entity`: Invalid profile field lengths or characters.
- **Acceptance Criteria:**
  - Unauthenticated requests to protected endpoints always return `401`.
  - First-time login automatically creates `users` and `user_preferences` with `INR` / `Asia/Kolkata` defaults.
  - User cannot read or update another user's profile.

---

### Module 2: Personal Dashboard

- **Purpose:** Deliver an immediate, actionable summary of today's priorities, upcoming dues, pending AI reviews, and recent activity.
- **User Stories:**
  - As a user, I open LifeOS and immediately see overdue bills, today's tasks, and today's events.
  - As a user, I see the total amount of bills due in the next 7 days and 30 days.
  - As a user, I see documents waiting for my AI extraction review so nothing slips through.
- **Functional Requirements:**
  - Aggregate summary endpoint returning:
    - `attention_today`: overdue bills, bills due today, tasks due today/overdue, today's events.
    - `due_soon`: bills due in next 7 days + total amount grouped by currency.
    - `upcoming_responsibilities`: pending AI reviews count, documents/warranties expiring in next 30 days, upcoming events in next 7 days.
    - `recent_activity`: last 5 uploaded documents / created items.
  - Quick-add actions from dashboard (Add Task, Add Bill, Upload Document).
- **API Requirements:** `GET /api/v1/dashboard/summary`.
- **Database Entities:** Read-only aggregation across `bills`, `tasks`, `events`, `documents`, `document_extractions`, `notifications`.
- **Validation Rules:** Optional query param `days_ahead` (integer, min 1, max 90, default 7).
- **Error Cases:**
  - `401 Unauthorized` if unauthenticated.
  - `422 Unprocessable Entity` if `days_ahead` is out of range.
- **Acceptance Criteria:**
  - Dashboard loads in < 500ms p95 for a typical user dataset (< 1,000 records).
  - All dates and "today" boundaries are computed using the user's configured `timezone`.
  - Dashboard renders cleanly even if the user has zero records (helpful empty state with quick-start actions).

---

### Module 3: Task and Reminder Management

- **Purpose:** Allow users to capture, organize, prioritize, and receive timely reminders for personal tasks and follow-ups.
- **User Stories:**
  - As a user, I can create a task with title, optional description, category, priority, and due date/time.
  - As a user, I can mark a task complete, edit it, or delete it.
  - As a user, I can attach one or more reminders to a task (or create standalone reminders) and snooze or dismiss them.
- **Functional Requirements:**
  - CRUD for `tasks` with filtering by `status`, `priority`, `category`, and due date range.
  - Status transitions: `pending` ↔ `in_progress` → `completed` / `cancelled`.
  - Linking optional `document_id` or `bill_id` to a task.
  - CRUD for `reminders` (`entity_type`: `task`, `bill`, `document`, `event`, `custom`).
  - Snooze action (`snoozed_until`) and dismiss action on reminders.
- **API Requirements:**
  - `GET /api/v1/tasks`, `POST /api/v1/tasks`, `GET /api/v1/tasks/{id}`, `PATCH /api/v1/tasks/{id}`, `DELETE /api/v1/tasks/{id}`
  - `GET /api/v1/reminders`, `POST /api/v1/reminders`, `PATCH /api/v1/reminders/{id}`, `POST /api/v1/reminders/{id}/snooze`, `DELETE /api/v1/reminders/{id}`
- **Database Entities:** `tasks`, `reminders`.
- **Validation Rules:**
  - `title`: required, 1–200 chars.
  - `priority`: `low | medium | high | urgent` (default `medium`).
  - `remind_at`: required for reminders; snooze duration must be in the future.
- **Error Cases:**
  - `404 Not Found`: Task/reminder does not exist or belongs to another user.
  - `422 Unprocessable Entity`: Invalid status/priority enum or empty title.
- **Acceptance Criteria:**
  - Completing a task sets `completed_at` and optionally cancels pending future reminders for that task.
  - Soft-deleted tasks are excluded from all list and dashboard queries.

---

### Module 4: Bills and Recurring Payment Tracking

- **Purpose:** Track one-time and recurring bills, subscriptions, payment deadlines, and payment history without executing financial transactions.
- **User Stories:**
  - As a user, I can add a bill or subscription with vendor, amount, currency (default INR), billing cycle, and due date.
  - As a user, I can mark a bill as paid, recording the payment date, amount, and optional receipt document.
  - As a user, when I mark a recurring bill as paid, LifeOS automatically advances `next_due_date` to the next cycle.
  - As a user, I can view my monthly/upcoming recurring commitments.
- **Functional Requirements:**
  - CRUD for `bills` with `billing_cycle`: `one_time`, `weekly`, `monthly`, `quarterly`, `yearly`.
  - Payment logging via `POST /api/v1/bills/{id}/payments`.
  - Automatic `next_due_date` calculation for recurring bills upon payment.
  - Status computation/updates (`upcoming`, `due_soon`, `overdue`, `paid`, `paused`, `cancelled`).
  - Optional link to source `document_id` (invoice/bill PDF) and payment receipt `document_id`.
- **API Requirements:**
  - `GET /api/v1/bills`, `POST /api/v1/bills`, `GET /api/v1/bills/{id}`, `PATCH /api/v1/bills/{id}`, `DELETE /api/v1/bills/{id}`
  - `POST /api/v1/bills/{id}/payments`, `GET /api/v1/bills/{id}/payments`
- **Database Entities:** `bills`, `bill_payments`, `reminders`.
- **Validation Rules:**
  - `amount`: numeric > 0, max 2 decimal places (`NUMERIC(12,2)`).
  - `currency_code`: 3-letter uppercase ISO 4217 code (default `INR`).
  - `due_date`: valid date.
- **Error Cases:**
  - `400 Bad Request` / `422`: Negative or zero amount, invalid billing cycle.
  - `404 Not Found`: Bill not found or not owned by user.
  - `409 Conflict`: Attempting to mark a `cancelled` bill as paid.
- **Acceptance Criteria:**
  - Marking a `monthly` bill due `2026-01-31` as paid advances `next_due_date` to `2026-02-28` (handles month-end clamping safely).
  - Payment history is preserved in `bill_payments` even if the bill is later paused.
  - LifeOS never initiates payments or connects to bank APIs.

---

### Module 5: Personal Document Vault

- **Purpose:** Provide private, encrypted, searchable storage for personal PDFs, images, receipts, warranties, and insurance documents.
- **User Stories:**
  - As a user, I can upload a PDF or image (JPEG, PNG, WebP) up to 10 MB into my private vault.
  - As a user, I can categorize documents (bill, receipt, warranty, insurance, id_reference, other), add notes, and set expiry dates.
  - As a user, I can preview or download my documents securely via short-lived signed URLs.
  - As a user, I can delete a document and have its file removed from object storage.
- **Functional Requirements:**
  - Multipart upload (or presigned upload + confirm) validated for MIME type, magic bytes, and size (max 10 MB).
  - Private Supabase Storage bucket (`user-documents`) with per-user path prefix `{user_id}/{document_id}/{filename}`.
  - Signed download/preview URLs with 120-second expiration.
  - Search and filter by title, `document_type`, `extraction_status`, and `expiry_date`.
- **API Requirements:**
  - `GET /api/v1/documents`, `POST /api/v1/documents`, `GET /api/v1/documents/{id}`, `PATCH /api/v1/documents/{id}`, `DELETE /api/v1/documents/{id}`
  - `GET /api/v1/documents/{id}/download-url`
- **Database Entities:** `documents`, `audit_logs`.
- **Validation Rules:**
  - Allowed MIME types: `application/pdf`, `image/jpeg`, `image/png`, `image/webp`.
  - Max file size: `10 * 1024 * 1024` bytes (10 MB).
  - Filename sanitized (strip path traversal, special chars).
- **Error Cases:**
  - `413 Payload Too Large`: File exceeds 10 MB.
  - `415 Unsupported Media Type`: Disallowed MIME type or mismatched magic bytes.
  - `404 Not Found`: Document does not exist or belongs to another user.
- **Acceptance Criteria:**
  - No document is ever accessible via a permanent public URL.
  - Deleting a document soft-deletes the DB record immediately and schedules/executes storage object deletion.

---

### Module 6: AI Document Information Extraction

- **Purpose:** Automatically extract structured metadata (dates, amounts, vendor, category, suggested reminders) from uploaded documents, subject to mandatory user review and confirmation.
- **User Stories:**
  - As a user, after uploading a bill or warranty PDF/photo, I see an extraction status (`queued` → `processing` → `pending_review`).
  - As a user, I can inspect extracted fields alongside confidence indicators, edit any incorrect values, and click **Confirm** to create the corresponding Bill, Event, or Reminder—or **Reject** the extraction.
  - As a user, if AI is unavailable, I can still keep the document and fill in details manually or click **Retry Extraction** later.
- **Functional Requirements:**
  - Asynchronous background job (`background_jobs`) triggered on upload (if user has AI extraction enabled).
  - Text extraction (PDF text layer + OCR fallback) followed by LLM structured JSON extraction.
  - Strict Pydantic schema validation of LLM output.
  - Review workflow: user edits/confirms extracted payload (`POST /api/v1/extractions/{id}/confirm`) which atomically creates the target record(s) (`bills`, `events`, `reminders`) linked to `document_id`.
- **API Requirements:**
  - `GET /api/v1/documents/{id}/extraction`
  - `POST /api/v1/documents/{id}/extract` (manual trigger / retry)
  - `POST /api/v1/extractions/{id}/confirm`
  - `POST /api/v1/extractions/{id}/reject`
- **Database Entities:** `document_extractions`, `background_jobs`, `documents`, `bills`, `events`, `reminders`, `audit_logs`.
- **Validation Rules:**
  - Confirmed payload must pass the same validation rules as manual Bill/Event/Reminder creation.
  - Cannot confirm an extraction that is already `confirmed` (idempotency check).
- **Error Cases:**
  - `409 Conflict`: Extraction already confirmed.
  - `422 Unprocessable Entity`: User-edited confirmation payload has invalid fields.
  - `503 Service Unavailable` (only on synchronous status/health checks; async extraction gracefully sets `status = 'failed'` without failing the upload).
- **Acceptance Criteria:**
  - No bill, reminder, or event is ever created automatically without explicit user confirmation.
  - Prompt injection attempts inside document text cannot alter system behavior or trigger unauthorized actions.

---

### Module 7: Calendar and Upcoming Events

- **Purpose:** Provide a unified chronological view of appointments, warranty/document expiries, bill due dates, and task deadlines.
- **User Stories:**
  - As a user, I can view a monthly/weekly/agenda calendar showing all my bills, tasks, document expiries, and personal events in one place.
  - As a user, I can create, edit, and delete standalone events/appointments (e.g., doctor visit, car service, visa renewal).
- **Functional Requirements:**
  - CRUD for `events` (`appointment`, `renewal`, `warranty_expiry`, `personal`, `other`).
  - Unified feed endpoint (`GET /api/v1/calendar/feed`) returning normalized calendar items across `events`, `bills` (due dates), `tasks` (due dates), and `documents` (expiry dates) within a requested `start` and `end` range.
- **API Requirements:**
  - `GET /api/v1/calendar/feed?start=...&end=...`
  - `GET /api/v1/events`, `POST /api/v1/events`, `GET /api/v1/events/{id}`, `PATCH /api/v1/events/{id}`, `DELETE /api/v1/events/{id}`
- **Database Entities:** `events`, plus read queries on `bills`, `tasks`, `documents`.
- **Validation Rules:**
  - `start` and `end` query params required on feed; max range 93 days per query to prevent unbounded scans.
  - `ends_at >= starts_at` when `ends_at` is provided.
- **Error Cases:**
  - `422 Unprocessable Entity`: `end < start` or range > 93 days.
  - `404 Not Found`: Event not found or not owned by user.
- **Acceptance Criteria:**
  - Calendar feed accurately reflects timezone-converted dates for the user's configured timezone.

---

### Module 8: Notification Management

- **Purpose:** Deliver timely reminders and alerts via in-app notifications, email, and Web Push (where supported), with user control over read state and subscriptions.
- **User Stories:**
  - As a user, I see unread notifications in a notification drawer and can mark them read or mark all read.
  - As a user, I receive email reminders for upcoming bills and important events.
  - As a user, I can opt in to browser/PWA Web Push notifications and revoke them at any time.
- **Functional Requirements:**
  - In-app notification feed with unread count.
  - Background scheduler/worker polls due `reminders` and dispatches via configured channels (`in_app`, `email`, `push`).
  - Web Push subscription registration & removal (`push_subscriptions`).
  - Idempotent dispatch (a reminder is not sent twice for the same trigger).
- **API Requirements:**
  - `GET /api/v1/notifications`, `PATCH /api/v1/notifications/{id}/read`, `POST /api/v1/notifications/read-all`
  - `POST /api/v1/notifications/push-subscriptions`, `DELETE /api/v1/notifications/push-subscriptions/{id}`
- **Database Entities:** `notifications`, `push_subscriptions`, `reminders`.
- **Validation Rules:**
  - Push subscription `endpoint` must be valid `https://` URL; `p256dh_key` and `auth_key` non-empty base64url strings.
- **Error Cases:**
  - `410 Gone` from push service automatically marks the `push_subscription` as `is_active = false`.
- **Acceptance Criteria:**
  - Notification dispatch failures (e.g., email provider down) are logged and retried with backoff without crashing the worker.

---

### Module 9: User Settings and Preferences

- **Purpose:** Allow users to configure localization, notification preferences, AI behavior, and exercise data privacy rights (export & account deletion).
- **User Stories:**
  - As a user, I can set my default currency (`INR`, `USD`, etc.), timezone (`Asia/Kolkata`, etc.), and date format (`DD/MM/YYYY`).
  - As a user, I can toggle email notifications, Web Push notifications, and automatic AI extraction on upload.
  - As a user, I can export all my LifeOS data as a downloadable archive/JSON.
  - As a user, I can permanently delete my account and all associated data.
- **Functional Requirements:**
  - Read/update `user_preferences`.
  - Data export endpoint (`POST /api/v1/settings/export`) generating a JSON bundle (plus signed links or zip) of user's records.
  - Account deletion (`DELETE /api/v1/settings/account`) requiring explicit confirmation token/phrase, triggering cascading deletion of DB records, storage objects, and Supabase Auth user.
- **API Requirements:**
  - `GET /api/v1/settings/preferences`, `PATCH /api/v1/settings/preferences`
  - `POST /api/v1/settings/export`
  - `DELETE /api/v1/settings/account`
- **Database Entities:** `user_preferences`, `users`, `audit_logs`, plus all user-owned tables on export/delete.
- **Validation Rules:**
  - `timezone`: valid IANA timezone string.
  - `currency_code`: valid 3-char ISO 4217 code.
  - `reminder_lead_days`: integer `0..30` (default `3`).
- **Error Cases:**
  - `422 Unprocessable Entity`: Invalid IANA timezone or unsupported date format.
- **Acceptance Criteria:**
  - Updating `timezone` or `currency_code` immediately reflects in subsequent dashboard and calendar responses.
  - Account deletion removes all private documents from Supabase Storage and prevents further login.
