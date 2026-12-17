# LifeOS Database Backup and Recovery

## Provisioning & Least Privilege

- Create a dedicated non-superuser application role for `lifeos` with `LOGIN` and privileges only on the `lifeos` database (`SELECT, INSERT, UPDATE, DELETE` on tables, `USAGE` on sequences).
- Keep `lifeos_test` isolated for automated testing; never run tests against `lifeos`.

## Backup Procedure

Run daily automated logical backups using `pg_dump` (custom format):

```bash
pg_dump --format=custom --no-owner --no-acl --dbname="$DATABASE_URL" --file="lifeos_$(date +%Y%m%d_%H%M%S).dump"
```

- **Retention**: Keep 7 daily, 4 weekly, and 3 monthly encrypted backups off-site.

## Restore Procedure (Disposable / Recovery Target Only)

```bash
pg_restore --no-owner --no-acl --dbname="$TARGET_DATABASE_URL" lifeos_backup.dump
```

## Migrations

1. Take a fresh backup before running migrations.
2. Run `alembic upgrade head` in `backend/`.
3. Verify `alembic current` matches the expected head revision and check `/health/ready`.

## Complete Local Backup & Restore (Database + Private Storage)

### Creating a Complete Backup

Use `scripts/backup-lifeos.ps1` to create an atomic, verified backup set containing both the PostgreSQL custom-format dump and the private uploaded document storage archive (`backend/.local_storage` by default, resolved from `app.core.config.Settings.local_storage_dir`):

```powershell
.\scripts\backup-lifeos.ps1
```

Backups are stored under `backups/<yyyy-MM-dd_HH-mm-ss>/` and contain:
- `<database_name>.dump` — PostgreSQL custom-format database dump (verified with `pg_restore --list`).
- `storage.zip` — Private storage archive preserving directory structure and filenames (excluding `.env*`, logs, caches, and temporary files).
- `manifest.json` — Timestamp, database name, `backup_type` (`"complete"`), `status` (`"complete"`), byte sizes, SHA-256 checksums for both files, `storage_source`, and `storage_empty`.

### Verifying Backup Integrity

Before restoring, `scripts/restore-lifeos.ps1` automatically verifies:
1. `manifest.json` exists and `status` is `"complete"` (and no `INCOMPLETE` marker is present).
2. Exact byte sizes and SHA-256 checksums match for both `<database_name>.dump` and `storage.zip`.
3. `storage.zip` entries contain no path traversal or unsafe paths.

### Restoring Database and Document Storage

Restore into a **new, isolated target database** and an **empty target storage directory** (protected databases `lifeos` and `lifeos_test` are refused):

```powershell
.\scripts\restore-lifeos.ps1 -BackupDir .\backups\<timestamp> -TargetDatabase lifeos_recovery -TargetStorageDir .\runtime\restored_storage
```

### Recovering After Partial Failure

- If a backup fails mid-run, `backup-lifeos.ps1` marks `manifest.json` with `"status": "failed"` and moves the partial directory to `backups/failed_<timestamp>/`, leaving existing backups untouched.
- If `restore-lifeos.ps1` fails during `pg_restore` or extraction, drop the newly created target database (`dropdb -U postgres <TargetDatabase>`) and remove the target storage directory; the source backup and production `lifeos` database remain untouched.

### Legacy Database-Only Backups

Older backups (such as `backups/2026-12-14_20-47-32`) have `storage_file: null` and `storage_bytes: 0` with no `backup_type` field. `restore-lifeos.ps1` detects these as **legacy database-only backups**, emits a warning that complete document recovery is not available, and restores only the database.
