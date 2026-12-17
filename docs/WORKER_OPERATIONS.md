# LifeOS Background Worker Operations

## Running the Worker

Run the unified worker as a separate process from the FastAPI API:

```bash
cd backend
python -m app.workers.runner
```

## Reliability & Recovery

- **Queue**: PostgreSQL-backed job queue using `FOR UPDATE SKIP LOCKED` so concurrent workers cannot double-process a job.
- **Retries**: Failed jobs use bounded retries with exponential backoff; exhausted jobs transition to `dead_letter` for inspection.
- **Graceful Shutdown**: On `SIGTERM`/`SIGINT`, the worker finishes the current job or releases locks cleanly before exiting.
- **AI Extraction**: Groq API failures preserve native PDF text extraction and never create bills/events/reminders without explicit user confirmation.
