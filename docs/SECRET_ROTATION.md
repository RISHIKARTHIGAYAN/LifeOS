# LifeOS Secret Rotation Procedure

**Status**: `PENDING USER ACTION` — Previously used development/troubleshooting credentials must be rotated before production launch.

## Secrets to Rotate

1. PostgreSQL application role password (`DATABASE_URL`)
2. `JWT_SECRET_KEY`
3. `LOCAL_SIGNED_URL_SECRET`
4. External integration keys (`GROQ_API_KEY`, email provider key, VAPID keys if exposed)

## Rotation Steps

1. Generate new cryptographically random secrets locally (`secrets.token_urlsafe(48)`).
2. Update the PostgreSQL application role password via `ALTER ROLE <app_role> WITH PASSWORD '...';`.
3. Update `.env` / platform secret manager with the new `DATABASE_URL`, `JWT_SECRET_KEY`, and `LOCAL_SIGNED_URL_SECRET`.
4. Restart both the **API** and **Worker** processes so new secrets take effect.
5. Verify `/health/ready` returns `200 OK` and existing sessions are invalidated cleanly (users re-authenticate with new JWTs).
