# LifeOS Document Storage Operations

## Security Model

- All uploaded documents are stored in a private directory (`LOCAL_STORAGE_PATH`), never in a public static folder.
- Downloads require both **JWT authentication + ownership verification** and a valid **HMAC-signed URL** (`LOCAL_SIGNED_URL_SECRET`) with short expiry.
- Filenames are sanitized and stored under user-scoped paths; raw filesystem paths are never exposed in API responses.

## Production Persistent Volume

- Mount a persistent volume (e.g., `/var/lib/lifeos/storage`) to both the **API** and **Worker** containers at `LOCAL_STORAGE_PATH`.
- Back up `LOCAL_STORAGE_PATH` alongside PostgreSQL backups so database metadata and stored files remain consistent.
