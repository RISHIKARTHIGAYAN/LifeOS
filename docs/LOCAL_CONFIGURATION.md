# LifeOS Local Configuration & Secret Rotation Guide

## 1. Required Environment Variables

### Backend (`backend/.env`)
- `ENVIRONMENT` (`development` or `production`)
- `DATABASE_URL` (PostgreSQL asyncpg URL for `lifeos`)
- `TEST_DATABASE_URL` (PostgreSQL asyncpg URL for `lifeos_test`)
- `JWT_SECRET_KEY` (>= 32 bytes)
- `LOCAL_SIGNED_URL_SECRET` (>= 32 bytes)
- `CORS_ORIGINS` (must include `http://127.0.0.1:3100`)
- `LOCAL_STORAGE_DIR` (private document storage directory)
- `LLM_PROVIDER=groq`, `GROQ_API_KEY`, `GROQ_MODEL=llama-3.3-70b-versatile`

### Frontend (`frontend/.env.local`)
- `NEXT_PUBLIC_API_URL=http://127.0.0.1:8001` (no secrets in `NEXT_PUBLIC_*`)

## 2. Development vs. Production-Like Local Configuration

- **Localhost HTTP**: `127.0.0.1:3100` (frontend) and `127.0.0.1:8001` (backend).
- **HTTPS**: Required only for LAN/private beta or live Web Push / Service Workers.

## 3. PostgreSQL Password Rotation Procedure (User-Executed)

1. Open `psql` as a superuser (`postgres`):
   ```powershell
   psql -U postgres -h 127.0.0.1 -p 5432 -d lifeos
   ```
2. Change the `lifeos` role password interactively (never pass passwords on the CLI):
   ```sql
   \password lifeos
   ```
3. Update `DATABASE_URL` (and `TEST_DATABASE_URL` if applicable) in `backend/.env` with the new password.
4. Restart FastAPI and the worker (`.\scripts\stop-lifeos.ps1` then `.\scripts\start-lifeos.ps1`).

## 4. JWT and Signed URL Secret Rotation Procedure (User-Executed)

1. Generate two independent 48-byte URL-safe secrets locally without logging them:
   ```powershell
   backend\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))"
   ```
2. Update `JWT_SECRET_KEY` and `LOCAL_SIGNED_URL_SECRET` in `backend/.env`.
3. Restart FastAPI and the worker. Existing JWTs and signed URLs will be invalidated immediately; users simply re-authenticate.

## 5. Groq Configuration

- Set `LLM_PROVIDER=groq` and `GROQ_API_KEY=<your-key>` in `backend/.env`.
- `GROQ_MODEL` defaults to `llama-3.3-70b-versatile`.
- If `GROQ_API_KEY` is unset, native PDF text extraction still works and the app remains usable.

## 6. Email and Web Push Configuration

- Console email provider is active in development; configure `RESEND_API_KEY` / SMTP and `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` for live delivery.

## 7. Storage Configuration

- `LOCAL_STORAGE_DIR` is private, outside `frontend/public/`, and never exposed in API responses.

## 8. Database Safety Verification

- Main database: `lifeos`
- Test database: `lifeos_test`
- `scripts/start-lifeos.ps1` fails closed unless `DATABASE_URL` resolves to `lifeos`.

## 9. Configuration Validation Commands

```powershell
cd backend; .\.venv\Scripts\pytest.exe tests/test_llm_provider.py -v
cd frontend; npm test -- src/__tests__/api-client-env.test.ts
```

## 10. Recovery Instructions

- If a rotation fails, restore the previous `backend/.env` value, verify `SELECT current_database();` via `psql`, and check `runtime/logs/backend.err.log`.
