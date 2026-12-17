# LifeOS — Database Design

**Version:** 1.0 (Phase 0)  
**Database Engine:** PostgreSQL 16  
**ORM / Migrations:** SQLAlchemy 2.0 (Async) + Alembic

---

## 1. Design Principles & Ownership Boundaries

1. **Strict User Ownership:** Every user-owned table has a non-null `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`. Every application query filters by `user_id = :current_user_id`.
2. **Supabase Auth Alignment:** `users.id` matches Supabase `auth.users.id` (`UUID` primary key), avoiding surrogate ID mapping mismatches.
3. **UTC Timestamps:** All timestamps use `TIMESTAMPTZ` stored in UTC. Date-only fields (like `bills.due_date`) use `DATE`.
4. **Monetary Precision:** Amounts use `NUMERIC(12, 2)` paired with `currency_code VARCHAR(3)` (default `'INR'`), avoiding floating-point rounding errors.
5. **Soft Delete vs Hard Delete:** Primary user records (`users`, `documents`, `bills`, `tasks`, `events`) support `deleted_at TIMESTAMPTZ` for safe recovery/auditing, while account deletion (`DELETE /api/v1/settings/account`) performs a hard cascade delete + storage purge.

---

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    users ||--|| user_preferences : has
    users ||--o{ documents : owns
    users ||--o{ bills : owns
    users ||--o{ tasks : owns
    users ||--o{ events : owns
    users ||--o{ reminders : owns
    users ||--o{ notifications : receives
    users ||--o{ push_subscriptions : registers
    users ||--o{ audit_logs : generates

    documents ||--o{ document_extractions : produces
    documents ||--o{ bills : source_for
    documents ||--o{ bill_payments : receipt_for
    documents ||--o{ tasks : linked_to
    documents ||--o{ events : linked_to

    bills ||--o{ bill_payments : records
    bills ||--o{ tasks : linked_to
    reminders ||--o{ notifications : triggers
```

---

## 3. Table Specifications

### 3.1 `users`
Mirrors authenticated identity from Supabase Auth.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK` | Matches Supabase `auth.users.id` |
| `email` | `VARCHAR(255)` | `NOT NULL, UNIQUE` | Lowercased |
| `full_name` | `VARCHAR(120)` | `NULL` | Display name |
| `avatar_url` | `TEXT` | `NULL` | Optional profile image URL |
| `role` | `VARCHAR(20)` | `NOT NULL DEFAULT 'user'` | Future-proofing (`user`, `admin`) |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` | Account status |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | Soft delete marker |

### 3.2 `user_preferences`
1:1 with `users`. Created automatically on user provisioning.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `user_id` | `UUID` | `PK, FK -> users(id) ON DELETE CASCADE` | |
| `currency_code` | `VARCHAR(3)` | `NOT NULL DEFAULT 'INR'` | ISO 4217 |
| `locale` | `VARCHAR(16)` | `NOT NULL DEFAULT 'en-IN'` | BCP 47 |
| `timezone` | `VARCHAR(64)` | `NOT NULL DEFAULT 'Asia/Kolkata'` | IANA timezone |
| `date_format` | `VARCHAR(16)` | `NOT NULL DEFAULT 'DD/MM/YYYY'` | `DD/MM/YYYY`, `MM/DD/YYYY`, `YYYY-MM-DD` |
| `email_notifications_enabled` | `BOOLEAN` | `NOT NULL DEFAULT true` | |
| `push_notifications_enabled` | `BOOLEAN` | `NOT NULL DEFAULT false` | |
| `ai_auto_extract_enabled` | `BOOLEAN` | `NOT NULL DEFAULT true` | User can opt out of auto AI |
| `reminder_lead_days` | `SMALLINT` | `NOT NULL DEFAULT 3` | Default days before due date |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### 3.3 `documents`
Private document metadata; binary file lives in Supabase Storage.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | |
| `user_id` | `UUID` | `NOT NULL, FK -> users(id) ON DELETE CASCADE` | |
| `title` | `VARCHAR(200)` | `NOT NULL` | User-editable display title |
| `original_filename` | `VARCHAR(255)` | `NOT NULL` | Sanitized original name |
| `mime_type` | `VARCHAR(100)` | `NOT NULL` | Validated MIME |
| `file_size_bytes` | `BIGINT` | `NOT NULL` | Max 10,485,760 |
| `storage_key` | `TEXT` | `NOT NULL, UNIQUE` | `{user_id}/{document_id}/{filename}` |
| `sha256_hash` | `CHAR(64)` | `NOT NULL` | Integrity & duplicate detection |
| `document_type` | `VARCHAR(32)` | `NOT NULL DEFAULT 'other'` | `bill`, `receipt`, `warranty`, `insurance`, `id_reference`, `vehicle`, `education`, `medical`, `other` |
| `extraction_status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'not_requested'` | `not_requested`, `queued`, `processing`, `pending_review`, `confirmed`, `rejected`, `failed` |
| `document_date` | `DATE` | `NULL` | Issue/invoice date |
| `expiry_date` | `DATE` | `NULL` | Warranty/policy expiry |
| `notes` | `TEXT` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | |

### 3.4 `document_extractions`
Stores AI extraction output, confidence, and human review state.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | |
| `document_id` | `UUID` | `NOT NULL, FK -> documents(id) ON DELETE CASCADE` | |
| `user_id` | `UUID` | `NOT NULL, FK -> users(id) ON DELETE CASCADE` | Denormalized for fast ownership check |
| `provider` | `VARCHAR(50)` | `NOT NULL` | e.g., `gemini`, `openai`, `local_ocr` |
| `model_name` | `VARCHAR(100)` | `NOT NULL` | e.g., `gemini-2.0-flash` |
| `raw_text_excerpt` | `TEXT` | `NULL` | Truncated OCR/PDF text (max 4000 chars) |
| `extracted_json` | `JSONB` | `NOT NULL DEFAULT '{}'` | Validated structured schema |
| `confidence_scores` | `JSONB` | `NOT NULL DEFAULT '{}'` | Per-field confidence `0.0..1.0` |
| `overall_confidence` | `NUMERIC(4,3)` | `NULL` | `0.000..1.000` |
| `status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'pending_review'` | `pending_review`, `confirmed`, `rejected`, `failed` |
| `error_message` | `TEXT` | `NULL` | Safe error summary if failed |
| `reviewed_at` | `TIMESTAMPTZ` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### 3.5 `bills`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | |
| `user_id` | `UUID` | `NOT NULL, FK -> users(id) ON DELETE CASCADE` | |
| `document_id` | `UUID` | `NULL, FK -> documents(id) ON DELETE SET NULL` | Source bill/invoice |
| `title` | `VARCHAR(200)` | `NOT NULL` | e.g., `BESCOM Electricity Bill` |
| `vendor_name` | `VARCHAR(150)` | `NULL` | |
| `category` | `VARCHAR(50)` | `NOT NULL DEFAULT 'utilities'` | `utilities`, `subscription`, `rent`, `insurance`, `telecom`, `other` |
| `amount` | `NUMERIC(12,2)` | `NOT NULL` | `> 0` |
| `currency_code` | `VARCHAR(3)` | `NOT NULL DEFAULT 'INR'` | |
| `billing_cycle` | `VARCHAR(20)` | `NOT NULL DEFAULT 'monthly'` | `one_time`, `weekly`, `monthly`, `quarterly`, `yearly` |
| `due_date` | `DATE` | `NOT NULL` | Current/initial due date |
| `next_due_date` | `DATE` | `NULL` | Next cycle due date |
| `auto_pay` | `BOOLEAN` | `NOT NULL DEFAULT false` | Informational flag only |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'upcoming'` | `upcoming`, `due_soon`, `overdue`, `paid`, `paused`, `cancelled` |
| `notes` | `TEXT` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | |

### 3.6 `bill_payments`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | |
| `bill_id` | `UUID` | `NOT NULL, FK -> bills(id) ON DELETE CASCADE` | |
| `user_id` | `UUID` | `NOT NULL, FK -> users(id) ON DELETE CASCADE` | |
| `document_id` | `UUID` | `NULL, FK -> documents(id) ON DELETE SET NULL` | Optional payment receipt |
| `amount` | `NUMERIC(12,2)` | `NOT NULL` | `> 0` |
| `currency_code` | `VARCHAR(3)` | `NOT NULL` | |
| `paid_at` | `TIMESTAMPTZ` | `NOT NULL` | |
| `payment_method` | `VARCHAR(50)` | `NULL` | e.g., `UPI`, `Card`, `NetBanking` |
| `reference_note` | `VARCHAR(255)` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### 3.7 `tasks`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | |
| `user_id` | `UUID` | `NOT NULL, FK -> users(id) ON DELETE CASCADE` | |
| `document_id` | `UUID` | `NULL, FK -> documents(id) ON DELETE SET NULL` | |
| `bill_id` | `UUID` | `NULL, FK -> bills(id) ON DELETE SET NULL` | |
| `title` | `VARCHAR(200)` | `NOT NULL` | |
| `description` | `TEXT` | `NULL` | |
| `category` | `VARCHAR(50)` | `NOT NULL DEFAULT 'personal'` | |
| `priority` | `VARCHAR(16)` | `NOT NULL DEFAULT 'medium'` | `low`, `medium`, `high`, `urgent` |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'pending'` | `pending`, `in_progress`, `completed`, `cancelled` |
| `due_at` | `TIMESTAMPTZ` | `NULL` | |
| `completed_at` | `TIMESTAMPTZ` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | |

### 3.8 `events`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | |
| `user_id` | `UUID` | `NOT NULL, FK -> users(id) ON DELETE CASCADE` | |
| `document_id` | `UUID` | `NULL, FK -> documents(id) ON DELETE SET NULL` | |
| `title` | `VARCHAR(200)` | `NOT NULL` | |
| `description` | `TEXT` | `NULL` | |
| `event_type` | `VARCHAR(32)` | `NOT NULL DEFAULT 'personal'` | `appointment`, `renewal`, `warranty_expiry`, `personal`, `other` |
| `starts_at` | `TIMESTAMPTZ` | `NOT NULL` | |
| `ends_at` | `TIMESTAMPTZ` | `NULL` | |
| `all_day` | `BOOLEAN` | `NOT NULL DEFAULT false` | |
| `location` | `VARCHAR(255)` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | |

### 3.9 `reminders`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | |
| `user_id` | `UUID` | `NOT NULL, FK -> users(id) ON DELETE CASCADE` | |
| `entity_type` | `VARCHAR(20)` | `NOT NULL` | `task`, `bill`, `document`, `event`, `custom` |
| `entity_id` | `UUID` | `NULL` | Polymorphic reference |
| `title` | `VARCHAR(200)` | `NOT NULL` | |
| `remind_at` | `TIMESTAMPTZ` | `NOT NULL` | |
| `channel` | `VARCHAR(16)` | `NOT NULL DEFAULT 'all'` | `in_app`, `email`, `push`, `all` |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'scheduled'` | `scheduled`, `sent`, `snoozed`, `dismissed`, `failed` |
| `snoozed_until` | `TIMESTAMPTZ` | `NULL` | |
| `sent_at` | `TIMESTAMPTZ` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### 3.10 `notifications` & `push_subscriptions`
- **`notifications`**: `id (UUID PK)`, `user_id (FK)`, `reminder_id (FK nullable)`, `dedup_key (VARCHAR 255, UNIQUE with user_id)`, `title (VARCHAR 200)`, `body (TEXT)`, `notification_type (VARCHAR 32)`, `resource_type (VARCHAR 20)`, `resource_id (UUID nullable)`, `action_url (VARCHAR 255)`, `status (VARCHAR 16: unread|read|dismissed)`, `in_app_status (delivered|disabled)`, `email_status (pending|sent|failed|skipped|disabled)`, `push_status (pending|sent|failed|skipped|disabled)`, `read_at (TIMESTAMPTZ)`, `created_at`.
- **`push_subscriptions`**: `id (UUID PK)`, `user_id (FK)`, `endpoint (TEXT)`, `p256dh_key (TEXT)`, `auth_key (TEXT)`, `user_agent (TEXT)`, `is_active (BOOLEAN DEFAULT true)`, `created_at`, `updated_at`. Unique index on `(user_id, endpoint)`.

### 3.11 `background_jobs` & `audit_logs`
- **`background_jobs`**: `id (UUID PK)`, `user_id (UUID nullable)`, `job_type (VARCHAR 50)`, `payload (JSONB)`, `status (VARCHAR 20: queued|processing|completed|failed|dead_letter)`, `attempts (INT DEFAULT 0)`, `max_attempts (INT DEFAULT 3)`, `run_after (TIMESTAMPTZ DEFAULT now())`, `locked_at (TIMESTAMPTZ)`, `last_error (TEXT)`, `created_at`, `updated_at`.
- **`audit_logs`**: `id (UUID PK)`, `user_id (UUID nullable)`, `action (VARCHAR 64)`, `resource_type (VARCHAR 32)`, `resource_id (UUID nullable)`, `metadata (JSONB)`, `ip_address (INET)`, `user_agent (TEXT)`, `created_at (TIMESTAMPTZ DEFAULT now())`.

---

## 4. Indexing Strategy

| Table | Index | Purpose |
|---|---|---|
| `documents` | `(user_id, created_at DESC) WHERE deleted_at IS NULL` | Fast vault listing |
| `documents` | `(user_id, expiry_date) WHERE deleted_at IS NULL AND expiry_date IS NOT NULL` | Expiring docs dashboard & calendar |
| `document_extractions` | `(document_id, created_at DESC)` | Latest extraction lookup |
| `document_extractions` | `(user_id, status) WHERE status = 'pending_review'` | Pending reviews badge |
| `bills` | `(user_id, next_due_date) WHERE deleted_at IS NULL` | Due soon & calendar feed |
| `tasks` | `(user_id, status, due_at) WHERE deleted_at IS NULL` | Dashboard & filtered task lists |
| `events` | `(user_id, starts_at) WHERE deleted_at IS NULL` | Calendar range queries |
| `reminders` | `(status, remind_at) WHERE status IN ('scheduled', 'snoozed')` | Worker polling index |
| `notifications` | `(user_id, status, created_at DESC)` | Unread count & feed |
| `background_jobs` | `(status, run_after) WHERE status = 'queued'` | Fast `SKIP LOCKED` job claiming |
| `audit_logs` | `(user_id, created_at DESC)` | Security audit trail |

---

## 5. Migration & RLS Considerations

1. **Alembic Migrations:** All schema changes are versioned in `backend/alembic/versions/` with reversible `upgrade()` and `downgrade()` scripts.
2. **Database-Level Defense-in-Depth (Optional RLS):** Even though FastAPI connects with a service/database role and enforces `user_id` in every SQLAlchemy query, Supabase PostgreSQL Row-Level Security (RLS) policies should be enabled on all user tables to block any accidental direct client access via Supabase PostgREST (`anon` key).
3. **Zero-Downtime Discipline:** Add new columns as nullable or with defaults before deploying code that writes them; never drop columns in the same release as code removal.
