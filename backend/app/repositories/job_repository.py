from datetime import datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dates import utc_now
from app.models.background_job import BackgroundJob


class JobRepository:
    """PostgreSQL-backed durable job queue (FOR UPDATE SKIP LOCKED)."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def has_active_document_job(self, document_id: UUID) -> bool:
        stmt = (
            select(BackgroundJob.id)
            .where(
                BackgroundJob.job_type == "extract_document",
                BackgroundJob.status.in_(["queued", "processing"]),
                BackgroundJob.payload["document_id"].astext == str(document_id),
            )
            .limit(1)
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none() is not None

    async def enqueue(
        self,
        *,
        job_type: str,
        payload: dict[str, Any],
        user_id: UUID | None = None,
        run_after: datetime | None = None,
        max_attempts: int = 3,
    ) -> BackgroundJob:
        job = BackgroundJob(
            user_id=user_id,
            job_type=job_type,
            payload=payload,
            status="queued",
            run_after=run_after or utc_now(),
            max_attempts=max_attempts,
        )
        self._session.add(job)
        await self._session.flush()
        return job

    async def claim_due_jobs(
        self, *, batch_size: int = 10, job_type: str | None = None
    ) -> list[BackgroundJob]:
        now = utc_now()
        filters = [
            BackgroundJob.status == "queued",
            BackgroundJob.run_after <= now,
        ]
        if job_type is not None:
            filters.append(BackgroundJob.job_type == job_type)

        stmt = (
            select(BackgroundJob)
            .where(*filters)
            .order_by(BackgroundJob.run_after.asc())
            .limit(batch_size)
            .with_for_update(skip_locked=True)
        )
        jobs = list((await self._session.execute(stmt)).scalars().all())
        for job in jobs:
            job.status = "processing"
            job.locked_at = now
            job.attempts += 1
        await self._session.flush()
        return jobs

    async def mark_completed(self, job: BackgroundJob) -> None:
        job.status = "completed"
        job.last_error = None
        await self._session.flush()

    async def mark_failed_or_retry(
        self,
        job: BackgroundJob,
        *,
        error_message: str,
        base_backoff_seconds: int = 15,
    ) -> bool:
        """Returns True if job will be retried, False if moved to dead_letter."""
        job.last_error = error_message[:500]
        if job.attempts < job.max_attempts:
            delay = base_backoff_seconds * (2 ** max(job.attempts - 1, 0))
            job.status = "queued"
            job.run_after = utc_now() + timedelta(seconds=delay)
            job.locked_at = None
            await self._session.flush()
            return True
        job.status = "dead_letter"
        await self._session.flush()
        return False
