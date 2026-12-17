import asyncio
import logging
import time

from app.core.config import get_settings
from app.core.email import get_email_provider
from app.core.llm import get_llm_provider
from app.core.logging import configure_logging
from app.core.ocr import get_ocr_provider
from app.core.push import get_push_provider
from app.core.storage import get_storage_client
from app.db.session import AsyncSessionLocal
from app.services.document_service import DocumentService
from app.workers.document_pipeline import run_extraction_batch
from app.workers.notification_pipeline import (
    run_notification_dispatch_batch,
    schedule_due_notifications,
)

logger = logging.getLogger(__name__)


async def worker_loop(
    poll_interval_seconds: float = 3.0,
    schedule_interval_seconds: float = 60.0,
    trash_purge_interval_seconds: float = 3600.0,
) -> None:
    settings = get_settings()
    configure_logging(settings.log_level)
    storage = get_storage_client(settings)
    ocr_provider = get_ocr_provider(settings)
    llm_provider = get_llm_provider(settings)
    email_provider = get_email_provider(settings)
    push_provider = get_push_provider(settings)

    last_schedule_monotonic = 0.0
    last_trash_purge_monotonic = 0.0
    logger.info("LifeOS background worker started (documents + notifications)")

    while True:
        try:
            now_mono = time.monotonic()
            if now_mono - last_schedule_monotonic >= schedule_interval_seconds:
                async with AsyncSessionLocal() as session:
                    await schedule_due_notifications(session=session)
                last_schedule_monotonic = now_mono

            if now_mono - last_trash_purge_monotonic >= trash_purge_interval_seconds:
                async with AsyncSessionLocal() as session:
                    purged = await DocumentService(
                        session, storage=storage
                    ).purge_expired_trash()
                    if purged > 0:
                        logger.info(
                            "Purged %d expired trashed document(s)", purged
                        )
                last_trash_purge_monotonic = now_mono

            async with AsyncSessionLocal() as session:
                extracted = await run_extraction_batch(
                    session=session,
                    storage=storage,
                    ocr_provider=ocr_provider,
                    llm_provider=llm_provider,
                )
            async with AsyncSessionLocal() as session:
                dispatched = await run_notification_dispatch_batch(
                    session=session,
                    email_provider=email_provider,
                    push_provider=push_provider,
                )

            if extracted == 0 and dispatched == 0:
                await asyncio.sleep(poll_interval_seconds)
        except asyncio.CancelledError:
            logger.info("LifeOS background worker stopping")
            raise
        except Exception:
            logger.exception("Worker loop iteration failed")
            await asyncio.sleep(poll_interval_seconds)


if __name__ == "__main__":
    asyncio.run(worker_loop())
