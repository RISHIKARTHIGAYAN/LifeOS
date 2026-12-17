# LifeOS Local Operations Guide

## Prerequisites

- Windows 11 with PostgreSQL 18.6 running on `127.0.0.1:5432`
- `backend/.venv` Python virtual environment configured
- `backend/.env` (`DATABASE_URL` pointing to `lifeos`) and `frontend/.env.local` (`NEXT_PUBLIC_API_URL=http://127.0.0.1:8001`)
- Node.js 24+ and npm 11+ with `frontend/node_modules` installed

## Development vs. Local Production Mode

- **Development Mode**: Hot-reloading servers (`uvicorn --reload`, `next dev`) for active coding.
- **Local Production Mode** (`start-lifeos.ps1`): Runs FastAPI (`127.0.0.1:8001`), the unified background worker (`python -m app.workers.runner`), and the compiled Next.js production server (`next start` on `127.0.0.1:3100`).

## Starting LifeOS

```powershell
.\scripts\start-lifeos.ps1
```

Preflight checks verify repository structure, `backend/.env`, `frontend/.env.local`, `lifeos` database connectivity (`SELECT current_database()`), and port availability (`8001`, `3100`). If startup fails partway, any processes started in that invocation are cleaned up automatically.

## Checking Status

```powershell
.\scripts\status-lifeos.ps1
```

Exit codes: `0` (running and healthy), `1` (unhealthy or port conflict), `2` (all services stopped).

## Stopping LifeOS

```powershell
.\scripts\stop-lifeos.ps1
```

Gracefully stops Frontend, Worker, and Backend (verifying exact PID and process name) and leaves PostgreSQL running.

## Viewing Logs

Logs are written with timestamps and automatic 5 MB rotation (`operations.log`, `backend.log`, `backend.err.log`, `worker.log`, `worker.err.log`, `frontend.log`, `frontend.err.log`, `backup.log`) under `runtime/logs/`.

## Backup Procedure

For strictest consistency between PostgreSQL and document files, stop the worker (`.\scripts\stop-lifeos.ps1`) before backing up:

```powershell
.\scripts\backup-lifeos.ps1
```

Creates `backups/YYYY-MM-DD_HH-mm-ss/` with `lifeos.dump`, `storage.zip`, and `manifest.json` (file sizes and SHA-256 hashes). Failed backups are marked with `INCOMPLETE`.

## Recovery Procedure

```powershell
.\scripts\restore-lifeos.ps1 -BackupDir .\backups\YYYY-MM-DD_HH-mm-ss
```

Verifies `manifest.json`, SHA-256 hashes, and safe ZIP entry paths before prompting for `RESTORE`. Restores into a newly created `lifeos_restore_YYYYMMDD_HHmmss` database and `runtime/recovery_storage_*` directory without overwriting `lifeos` or `lifeos_test`.

## Safe Database & Worker Handling

- `lifeos` is the main application database; `lifeos_test` is strictly for automated tests.
- `start-lifeos.ps1` fails closed if the configured database is not `lifeos`.

## Local Network Access Limitations

- Services bind to `127.0.0.1` for local-only access. LAN or remote private beta access (and live Web Push / Service Workers) requires HTTPS via a local reverse proxy.

## Troubleshooting

- **Port conflict**: `start-lifeos.ps1` reports if `8001` or `3100` is occupied by an unmanaged process. Stop the conflicting process or pass `-BackendPort` / `-FrontendPort`.
- **After Windows restart**: Ensure PostgreSQL 18.6 is running, then run `.\scripts\start-lifeos.ps1` (stale PID files are cleaned automatically).

## Post-Rotation Live Smoke Test

After completing secret rotation in `docs/LOCAL_CONFIGURATION.md`:

1. Start LifeOS: `.\scripts\start-lifeos.ps1`
2. Verify health: `.\scripts\status-lifeos.ps1` (expect `EXIT_CODE=0`, `/health` and `/health/ready` `PASS (200)`, `/login` `PASS (200)`).
3. Open `http://127.0.0.1:3100/login`, sign in, and verify Dashboard, Tasks, Reminders, Bills, Calendar, Notifications badge, and Vault document upload/download.
4. Stop LifeOS cleanly: `.\scripts\stop-lifeos.ps1`.
