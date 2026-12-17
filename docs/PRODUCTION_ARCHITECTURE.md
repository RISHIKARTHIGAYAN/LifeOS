# LifeOS Production Architecture

## Recommended Primary Architecture (Early-Stage SaaS MVP)

LifeOS uses a modular monolith architecture designed for low operational overhead and strong data privacy:

- **Frontend**: Next.js 15 (App Router, React 19, TypeScript, Tailwind CSS) — hosted on a Node.js container or Vercel, communicating with the backend over HTTPS.
- **Backend API**: FastAPI modular monolith (`backend/app/main.py`) — hosted as a container/service behind a TLS-terminating reverse proxy (e.g., Caddy, Nginx, or platform load balancer).
- **Background Worker**: Unified worker (`python -m app.workers.runner`) — runs as a separate process/container sharing the same PostgreSQL database and persistent document storage volume.
- **Database**: Managed PostgreSQL 16+ (or dedicated PostgreSQL instance) with least-privilege application role.
- **Document Storage**: Persistent private volume mounted at `LOCAL_STORAGE_PATH` (shared between API and worker containers; never exposed via public web root).
- **External Integrations**:
  - **LLM**: Groq API (`GROQ_API_KEY`) for document extraction, with native PDF text extraction preserved as fallback.
  - **Email**: Resend/SMTP provider for verification and password reset emails.
  - **Web Push**: VAPID keys (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`) for browser push notifications.

## Fallback Architecture

- Single VPS (e.g., 2 vCPU / 4 GB RAM) running `docker-compose.yml` with Caddy/Nginx for automatic HTTPS, PostgreSQL on a persistent volume, and daily encrypted off-site backups.
