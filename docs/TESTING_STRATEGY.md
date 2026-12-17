# LifeOS — Testing & Quality Strategy

**Version:** 1.0 (Phase 0)  
**Goal:** High confidence for a solo developer with fast, deterministic CI checks and zero flaky AI dependencies.

---

## 1. Testing Pyramid & Tools

| Layer | Scope | Tools | Run Frequency |
|---|---|---|---|
| **Unit Tests** | Pure domain logic: recurring bill date math, timezone conversions, file magic-byte validation, Pydantic extraction schemas, prompt-injection sanitization | `pytest` (Backend), `Vitest` (Frontend) | Every commit / local save |
| **Integration Tests** | FastAPI endpoints + real PostgreSQL test DB (Docker), ownership isolation (IDOR checks), worker job claiming (`SKIP LOCKED`), `MockLLMProvider` | `pytest` + `httpx.AsyncClient` + Test Postgres | Every PR (GitHub Actions) |
| **Component Tests** | Key UI flows: Extraction Review form, Bill Payment modal, Dashboard empty/populated states | `Vitest` + React Testing Library | Every PR |
| **API & Host Integration** | End-to-end API flows against `lifeos_test` | `pytest` + host integration script | Every PR / Pre-merge |

---

## 2. Deterministic AI Testing

Never call live paid/rate-limited LLM APIs in CI:
- Use `MockLLMProvider` and `MockOCRProvider` in integration tests to return deterministic `ExtractionOutputSchema` fixtures (valid bill, low-confidence receipt, malformed JSON, simulated timeout/`503`, OCR fallback).
- Use `MockEmailProvider` and `MockPushProvider` in worker tests to verify notification deduplication, quiet hours, expired `410` push subscription cleanup, disabled channels, and `dead_letter` retry limits without calling live Resend or browser push services.
- Maintain a small, anonymized **golden sample set** (5–10 synthetic Indian utility bills, receipts, and warranty PDFs) to manually benchmark real `GeminiProvider` accuracy during Phase 3.

---

## 3. Mandatory Security & Isolation Test Cases

Every PR touching API routes must pass automated tests verifying:
1. **Unauthenticated Rejection:** Protected endpoints return `401` without a valid JWT.
2. **Cross-User Isolation (IDOR):** User B attempting `GET/PATCH/DELETE` on User A's `bill`, `task`, `document`, `extraction`, `event`, or `reminder` receives `404 Not Found`.
3. **Upload Abuse:** Files `> 10 MB` return `413`; `.exe`/`.html` renamed to `.pdf` return `415`.
4. **Human-in-the-Loop Guardrail:** Completing the AI extraction worker job leaves `bills`/`events`/`reminders` unchanged until `POST /api/v1/extractions/{id}/confirm` is explicitly called.
5. **Account Deletion:** After `DELETE /api/v1/settings/account`, all user rows and storage objects are removed.

---

## 4. Non-Browser Validation Workflow

### Backend
- Run `pytest` in `backend/` (uses `lifeos_test` via `TEST_DATABASE_URL`, never `lifeos`).
- Run the host integration script against a local backend connected to `lifeos_test` when available.

### Frontend
- `npm test` — Vitest component and unit tests
- `npm run typecheck` — TypeScript (`tsc --noEmit`)
- `npm run lint` — ESLint (`eslint .`)
- `npm run build` — Next.js production build
