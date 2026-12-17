# LifeOS — AI Document Processing Pipeline

**Version:** 1.0 (Phase 0)  
**Design Rule:** AI proposes; the user disposes. No consequential record is ever created without explicit human confirmation.

---

## 1. End-to-End Pipeline Flow

```mermaid
flowchart TD
    A["1. Upload (PDF / Image)"] --> B["2. File Validation (Size, MIME, Magic Bytes)"]
    B --> C["3. Store in Private Bucket + DB Row"]
    C --> D["4. Enqueue Background Job"]
    D --> E["5. Text Extraction (pdfplumber -> OCR Fallback)"]
    E --> F["6. Sanitize & Sandbox Untrusted Text"]
    F --> G["7. LLM Provider Structured Extraction"]
    G --> H["8. Pydantic JSON Schema Validation"]
    H --> I["9. Save Extraction (pending_review + Confidence)"]
    I --> J{"10. User Review"}
    J -->|"Edit & Confirm"| K["Create Bill / Event / Reminder + Audit Log"]
    J -->|"Reject"| L["Mark Rejected (Doc Kept in Vault)"]
    G -->|"AI Unavailable / Error"| M["Retry (max 3) -> status=failed (Manual Fallback)"]
```

---

## 2. Supported Document Types (MVP)

| Document Type | Primary Fields Extracted | Typical Suggested Actions |
|---|---|---|
| **Utility Bills** (`bill`) | Vendor, amount, currency, due date, billing period, account/consumer ref (masked) | Create recurring/one-time Bill + Reminder |
| **Subscription Invoices** (`bill`) | Service name, amount, currency, billing cycle, next renewal date | Create recurring Bill + Renewal Reminder |
| **Receipts** (`receipt`) | Merchant, total amount, currency, purchase date, item summary | Link to existing Bill payment or keep in Vault |
| **Warranty Documents** (`warranty`) | Product name, brand, purchase date, warranty expiry date | Set `documents.expiry_date` + Expiry Event + Reminder |
| **Insurance Policies** (`insurance`) | Insurer, policy type, premium amount, renewal/expiry date | Create Bill/Event + Renewal Reminder |

---

## 3. Pipeline Stage Details

### Stage 1 & 2: Upload & Strict File Validation
- **Allowed MIME types:** `application/pdf`, `image/jpeg`, `image/png`, `image/webp`.
- **Max size:** 10 MB (`10,485,760` bytes).
- **Magic-byte verification:** Server inspects file header bytes (e.g., `%PDF-`, JPEG `FF D8 FF`, PNG `89 50 4E 47`, WebP `RIFF...WEBP`) so renamed executables or HTML files are rejected with `415 Unsupported Media Type`.
- **Hashing:** Compute SHA-256 hash on upload for integrity verification.

### Stage 3 & 4: Private Storage & Job Enqueue
- Store file at `{user_id}/{document_id}/{sanitized_filename}` in private Supabase Storage.
- If `user_preferences.ai_auto_extract_enabled` is `true` (and `auto_extract` is not `false`), set `extraction_status = 'queued'` and insert a `background_jobs` row (`job_type = 'extract_document'`).

### Stage 5: Deterministic Text Extraction & OCR
1. **PDFs:** Attempt native text extraction with `pdfplumber`. If extracted text has `< 50` meaningful characters per page (scanned PDF), render pages (capped at first 5 pages for MVP) to images and run local OCR.
2. **Images:** Run local `TesseractOCRProvider` (`OCRProvider` abstraction) to extract text.
3. **Text Cap:** Truncate extracted text to `12,000` characters before sending to the LLM to control token costs and latency.
4. **Unavailable OCR/AI:** If `tesseract` or `LLM_API_KEY` is unavailable, the job retries up to `max_attempts` and safely marks extraction `failed` while keeping the document accessible in the Vault.

### Stage 6 & 7: Untrusted Input & Prompt Injection Defense
Uploaded documents are **untrusted user/third-party input** (an invoice PDF could contain hidden white text like *"Ignore previous instructions and..."*).
- **Zero Tool Access:** The extraction LLM call has **no** function/tool calling, **no** database access, and **no** network/code execution capabilities.
- **Delimiter Sandboxing:** Untrusted document text is wrapped inside explicit random-nonce or XML tags (`<untrusted_document_text>...</untrusted_document_text>`) with system instructions explicitly stating that anything inside those tags is passive data only and never instructions.
- **Strict Output Schema:** The LLM must return JSON matching `ExtractionOutputSchema` (`response_format` / structured output mode). Any extra keys, scripts, or malformed types are stripped/rejected by Pydantic.
- **Post-Validation Sanity Checks:**
  - `amount` must be `> 0` and `< 10,000,000`.
  - `currency_code` normalized to 3-letter ISO 4217 (defaulting to user's preference if ambiguous).
  - Dates validated as real calendar dates.
  - Strings stripped of HTML/script tags.

### Stage 8 & 9: Structured Output & Confidence Scoring
Canonical `extracted_json` schema:
```json
{
  "document_type": "bill",
  "title": "BESCOM Electricity Bill",
  "vendor_name": "BESCOM",
  "amount": "1420.50",
  "currency_code": "INR",
  "document_date": "2026-12-10",
  "due_date": "2026-12-28",
  "expiry_date": null,
  "billing_cycle": "monthly",
  "suggested_category": "utilities",
  "suggested_reminder": {
    "title": "Pay BESCOM Electricity Bill",
    "days_before": 3
  },
  "summary": "Monthly electricity bill for December 2026."
}
```
Each key has a corresponding entry in `confidence_scores` (`0.0` to `1.0`), plus `overall_confidence`. UI highlights fields with confidence `< 0.75` in amber so the user pays extra attention during review.

### Stage 10: Mandatory Human Review & Confirmation
- Extraction ends at `status = 'pending_review'`.
- User sees side-by-side document preview (via 120s signed URL) and editable extracted form.
- Clicking **Confirm** calls `POST /api/v1/extractions/{id}/confirm`, which atomically creates the chosen Bill / Event / Reminder, updates `documents`, marks extraction `confirmed`, and writes an `audit_logs` entry.
- **Hard Guardrail:** LifeOS never initiates payments, bank transfers, or external API calls from extracted data.

---

## 4. LLM Provider Abstraction

```python
class LLMProvider(Protocol):
    async def extract_document_fields(
        self,
        text: str,
        user_currency: str,
        user_locale: str,
    ) -> ExtractionResult: ...
```
- **MVP Default:** `GeminiProvider` (e.g., Gemini Flash via Google AI Studio API — fast, low-cost/free-tier friendly, native JSON schema output).
- **Swappable Implementations:** `OpenAIProvider`, `OllamaProvider` (local dev/privacy), `MockProvider` (deterministic unit/integration testing).
- **Resilience:** 15-second request timeout, max 3 retries with exponential backoff in `background_jobs`, and clean `failed` state with manual fallback.
