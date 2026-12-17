# LifeOS Production Environment Setup

## Backend Required Variables (`ENVIRONMENT=production`)

- `ENVIRONMENT=production`
- `DEBUG=false`
- `DATABASE_URL` — PostgreSQL asyncpg connection string (`postgresql+asyncpg://...`)
- `JWT_SECRET_KEY` — Cryptographically random secret (>= 32 bytes)
- `LOCAL_SIGNED_URL_SECRET` — Cryptographically random secret (>= 32 bytes)
- `CORS_ORIGINS` — Explicit JSON array or comma-separated list of allowed frontend origins (e.g., `https://app.lifeos.example.com`)
- `LOCAL_STORAGE_PATH` — Absolute path to persistent private storage volume

## Backend Optional / Integration Variables

- `GROQ_API_KEY` — Required if AI document extraction is enabled
- `EMAIL_PROVIDER` / `RESEND_API_KEY` — Required for production email verification & password reset
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` — Required for Web Push

## Frontend Variables

- `NEXT_PUBLIC_API_URL` — Public HTTPS URL of the backend API (no secrets in `NEXT_PUBLIC_*`)

## Secret Generation

Generate secrets locally without printing them to logs or chat:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```
