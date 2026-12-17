# LifeOS — REST API Specification

**Version:** 1.0 (Phase 0)  
**Base URL:** `/api/v1`  
**Content-Type:** `application/json` (except `multipart/form-data` for document upload)

---

## 1. Authentication, Versioning & Common Conventions

- **Authentication:** All endpoints (except `/health` and `/ready`) require `Authorization: Bearer <supabase_jwt>`.
- **Ownership:** All resource lookups implicitly scope to `current_user.id`. Accessing another user's resource returns `404 Not Found` (preventing ID enumeration).
- **Pagination:** List endpoints accept `?limit=20&offset=0` (max `limit=100`) and return `{ "items": [...], "total": 42, "limit": 20, "offset": 0 }`.
- **Standard Error Response:**
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable error summary",
    "details": [
      { "field": "amount", "issue": "must be greater than 0" }
    ],
    "request_id": "req_01J..."
  }
}
```
- **Common HTTP Status Codes:** `200 OK`, `201 Created`, `204 No Content`, `400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `409 Conflict`, `413 Payload Too Large`, `415 Unsupported Media Type`, `422 Unprocessable Entity`, `429 Too Many Requests`, `500 Internal Server Error`.

---

## 2. System Health Endpoints (Unauthenticated)

| Method | Path | Description | Response |
|---|---|---|---|
| `GET` | `/health` | Liveness probe | `200 { "status": "ok" }` |
| `GET` | `/ready` | Readiness probe (checks DB connectivity) | `200 { "status": "ready", "db": "ok" }` or `503` |

---

## 3. Module 1: Auth & Profile

| Method | Path | Description | Request / Response |
|---|---|---|---|
| `GET` | `/api/v1/auth/me` | Get current user profile + preferences | `200 { "id": "...", "email": "...", "full_name": "...", "preferences": {...} }` |
| `PATCH` | `/api/v1/auth/me` | Update profile (`full_name`, `avatar_url`) | Req: `{ "full_name": "Aarav Sharma" }` → `200 UserProfile` |
| `POST` | `/api/v1/auth/logout` | Record server-side logout audit event | `204 No Content` |

---

## 4. Module 2: Personal Dashboard

| Method | Path | Description | Query / Response |
|---|---|---|---|
| `GET` | `/api/v1/dashboard/summary` | Aggregated dashboard data | Query: `?days_ahead=7` (`1..90`) |

**Response (`200 OK`):**
```json
{
  "timezone": "Asia/Kolkata",
  "attention_today": {
    "overdue_bills": [],
    "due_today_bills": [],
    "due_today_tasks": [],
    "today_events": []
  },
  "due_soon": {
    "days_ahead": 7,
    "bills": [],
    "totals_by_currency": { "INR": "4850.00" }
  },
  "upcoming_responsibilities": {
    "pending_extractions_count": 2,
    "expiring_documents_30d": [],
    "upcoming_events_7d": []
  },
  "recent_activity": {
    "recent_documents": [],
    "recent_tasks": []
  }
}
```

---

## 5. Module 3: Tasks & Reminders

### Tasks
| Method | Path | Description |
|---|---|---|
| `GET` | `/api/v1/tasks` | List tasks (`?status=pending&priority=high&category=...&limit=20&offset=0`) |
| `POST` | `/api/v1/tasks` | Create task (`201 Created`) |
| `GET` | `/api/v1/tasks/{id}` | Get task detail |
| `PATCH` | `/api/v1/tasks/{id}` | Update task fields or status |
| `DELETE` | `/api/v1/tasks/{id}` | Soft-delete task (`204 No Content`) |

**Create Task Request (`POST /api/v1/tasks`):**
```json
{
  "title": "Renew car insurance",
  "description": "Compare quotes before policy expiry",
  "category": "finance",
  "priority": "high",
  "due_at": "2026-12-20T10:00:00Z",
  "document_id": null,
  "bill_id": null
}
```

### Reminders
| Method | Path | Description |
|---|---|---|
| `GET` | `/api/v1/reminders` | List reminders (`?status=scheduled`) |
| `POST` | `/api/v1/reminders` | Create reminder (`201 Created`) |
| `PATCH` | `/api/v1/reminders/{id}` | Update reminder |
| `POST` | `/api/v1/reminders/{id}/snooze` | Snooze reminder (`{ "snoozed_until": "2026-12-15T09:00:00Z" }`) |
| `DELETE` | `/api/v1/reminders/{id}` | Delete reminder (`204 No Content`) |

---

## 6. Module 4: Bills & Recurring Payments

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/v1/bills` | List bills (`?status=upcoming&billing_cycle=monthly&category=...`) |
| `POST` | `/api/v1/bills` | Create bill (`201 Created`) |
| `GET` | `/api/v1/bills/{id}` | Get bill detail |
| `PATCH` | `/api/v1/bills/{id}` | Update bill |
| `DELETE` | `/api/v1/bills/{id}` | Soft-delete bill (`204 No Content`) |
| `POST` | `/api/v1/bills/{id}/payments` | Log payment & advance `next_due_date` (`201 Created`) |
| `GET` | `/api/v1/bills/{id}/payments` | List payment history for a bill |

**Create Bill Request (`POST /api/v1/bills`):**
```json
{
  "title": "Airtel Fiber Broadband",
  "vendor_name": "Bharti Airtel",
  "category": "telecom",
  "amount": "999.00",
  "currency_code": "INR",
  "billing_cycle": "monthly",
  "due_date": "2026-12-25",
  "auto_pay": false,
  "document_id": null,
  "notes": "Home Wi-Fi plan"
}
```

**Log Payment Request (`POST /api/v1/bills/{id}/payments`):**
```json
{
  "amount": "999.00",
  "currency_code": "INR",
  "paid_at": "2026-12-24T14:30:00Z",
  "payment_method": "UPI",
  "reference_note": "GPay ref 12345",
  "document_id": null
}
```

---

## 7. Module 5: Personal Document Vault

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/v1/documents` | List documents (`?document_type=bill&extraction_status=pending_review&q=airtel`) |
| `POST` | `/api/v1/documents` | Upload document (`multipart/form-data`: `file`, `title`, `document_type`, `expiry_date`, `auto_extract`) → `201 Created` |
| `GET` | `/api/v1/documents/{id}` | Get document metadata + latest extraction summary |
| `PATCH` | `/api/v1/documents/{id}` | Update title, `document_type`, `document_date`, `expiry_date`, `notes` |
| `DELETE` | `/api/v1/documents/{id}` | Soft-delete document + enqueue storage deletion (`204 No Content`) |
| `GET` | `/api/v1/documents/{id}/download-url` | Generate short-lived (120s) signed URL (`200 { "url": "https://...", "expires_in": 120 }`) |

---

## 8. Module 6: AI Document Extraction

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/v1/documents/{id}/extraction` | Get latest extraction result & confidence scores |
| `POST` | `/api/v1/documents/{id}/extract` | Manually trigger or retry extraction (`202 Accepted`; `409` if already queued/processing) |
| `PATCH` | `/api/v1/extractions/{id}` | Save user edits to `extracted_json` while `pending_review` |
| `POST` | `/api/v1/extractions/{id}/confirm` | Confirm (with optional user edits) & create linked Bill/Task/Reminder (`409` if already confirmed) |
| `POST` | `/api/v1/extractions/{id}/reject` | Reject extraction (`200 OK`) |

**Confirm Extraction Request (`POST /api/v1/extractions/{id}/confirm`):**
```json
{
  "create_bill": {
    "title": "BESCOM Electricity Bill",
    "vendor_name": "BESCOM",
    "category": "utilities",
    "amount": "1420.50",
    "currency_code": "INR",
    "billing_cycle": "monthly",
    "due_date": "2026-12-28"
  },
  "create_event": null,
  "create_reminder": {
    "title": "Pay BESCOM bill",
    "remind_at": "2026-12-25T09:00:00+05:30",
    "channel": "all"
  },
  "update_document": {
    "document_type": "bill",
    "document_date": "2026-12-10",
    "expiry_date": null
  }
}
```
**Response (`200 OK`):** Returns IDs of created/updated records (`bill_id`, `event_id`, `reminder_id`).

---

## 9. Module 7: Calendar & Events

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/v1/calendar/feed` | Unified feed (`?start=2026-12-01&end=2026-12-31`, max 93 days) |
| `GET` | `/api/v1/events` | List custom events |
| `POST` | `/api/v1/events` | Create event (`201 Created`) |
| `GET` | `/api/v1/events/{id}` | Get event detail |
| `PATCH` | `/api/v1/events/{id}` | Update event |
| `DELETE` | `/api/v1/events/{id}` | Soft-delete event (`204 No Content`) |

---

## 10. Module 8: Notifications, Preferences & Push Subscriptions

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/v1/notifications` | List notifications (`?status=unread`) |
| `GET` | `/api/v1/notifications/unread-count` | Get unread notification count |
| `PATCH` | `/api/v1/notifications/{id}/read` | Mark single notification read |
| `POST` | `/api/v1/notifications/read-all` | Mark all unread notifications read |
| `DELETE` | `/api/v1/notifications/{id}` | Dismiss notification (`204 No Content`) |
| `GET` | `/api/v1/notification-preferences` | Get notification channels, lead times, quiet hours, timezone |
| `PATCH` | `/api/v1/notification-preferences` | Update notification preferences & quiet hours |
| `GET` | `/api/v1/push-subscriptions/vapid-public-key` | Check VAPID configuration and get public key |
| `GET` | `/api/v1/push-subscriptions` | List user's registered Web Push subscriptions |
| `POST` | `/api/v1/push-subscriptions` | Register Web Push VAPID subscription (`201 Created`) |
| `DELETE` | `/api/v1/push-subscriptions/{id}` | Remove push subscription (`204 No Content`) |

---

## 11. Module 9: User Settings & Privacy

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/v1/settings/preferences` | Get all user preferences (localization, AI, notifications) |
| `PATCH` | `/api/v1/settings/preferences` | Update currency, locale, timezone, date_format, AI/notification toggles |
| `POST` | `/api/v1/settings/export` | Create temporary ZIP or JSON export (`{ "format": "zip" \| "json" }`) with signed download URL |
| `GET` | `/api/v1/settings/exports/{export_id}` | Download signed export archive (authenticated owner + HMAC token required) |
| `DELETE` | `/api/v1/settings/account` | Permanently delete account, storage files & cascade records (`{ "confirmation": "DELETE MY ACCOUNT" }`) → `204` |
