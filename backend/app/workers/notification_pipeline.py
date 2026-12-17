import logging
from datetime import datetime, timedelta
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dates import (
    advance_reminder_datetime,
    is_within_quiet_hours,
    next_quiet_hours_end_utc,
    today_in_tz,
    utc_now,
)
from app.core.email import EmailProvider, EmailUnavailableError, render_notification_email
from app.core.push import PushProvider, PushSubscriptionExpiredError, PushUnavailableError
from app.models.background_job import BackgroundJob
from app.models.bill import Bill
from app.models.document import Document
from app.models.event import Event
from app.models.reminder import Reminder
from app.models.task import Task
from app.models.user import User
from app.repositories.job_repository import JobRepository
from app.repositories.notification_repository import NotificationRepository
from app.repositories.user_repository import UserRepository

logger = logging.getLogger(__name__)


async def schedule_due_notifications(
    *,
    session: AsyncSession,
    now_utc: datetime | None = None,
) -> int:
    """Scan due responsibilities across all active users and enqueue idempotent notifications."""
    now = now_utc or utc_now()
    notif_repo = NotificationRepository(session)
    job_repo = JobRepository(session)

    users = (
        await session.execute(
            select(User).where(User.is_active.is_(True), User.deleted_at.is_(None))
        )
    ).scalars().all()

    created_count = 0

    for user in users:
        prefs = user.preferences
        tz_name = prefs.timezone
        today_local = today_in_tz(tz_name, now)

        in_quiet = is_within_quiet_hours(
            now_utc=now,
            timezone_name=tz_name,
            quiet_enabled=prefs.quiet_hours_enabled,
            quiet_start=prefs.quiet_hours_start,
            quiet_end=prefs.quiet_hours_end,
        )
        run_after = (
            next_quiet_hours_end_utc(
                now_utc=now,
                timezone_name=tz_name,
                quiet_start=prefs.quiet_hours_start or "22:00",
                quiet_end=prefs.quiet_hours_end or "07:00",
            )
            if in_quiet
            else now
        )

        in_app_status = "delivered" if prefs.in_app_notifications_enabled else "disabled"
        email_status = "pending" if prefs.email_notifications_enabled else "disabled"
        push_status = "pending" if prefs.push_notifications_enabled else "disabled"

        candidates: list[dict] = []

        # 1 & 2. Upcoming and Overdue Bills
        effective_due = func.coalesce(Bill.next_due_date, Bill.due_date)
        bill_end = today_local + timedelta(days=prefs.bill_lead_days)
        bills = (
            await session.execute(
                select(Bill).where(
                    Bill.user_id == user.id,
                    Bill.deleted_at.is_(None),
                    Bill.status.in_(["upcoming", "due_soon", "overdue"]),
                    effective_due <= bill_end,
                )
            )
        ).scalars().all()
        for b in bills:
            due_d = b.next_due_date or b.due_date
            if due_d < today_local:
                candidates.append(
                    {
                        "dedup_key": f"bill_overdue:{b.id}:{due_d.isoformat()}",
                        "title": f"Overdue bill: {b.title}",
                        "body": f"{b.currency_code} {b.amount} was due on {due_d.isoformat()}.",
                        "notification_type": "bill_overdue",
                        "resource_type": "bill",
                        "resource_id": b.id,
                        "action_url": "/bills",
                    }
                )
            else:
                candidates.append(
                    {
                        "dedup_key": f"bill_due:{b.id}:{due_d.isoformat()}",
                        "title": f"Upcoming bill: {b.title}",
                        "body": f"{b.currency_code} {b.amount} is due on {due_d.isoformat()}.",
                        "notification_type": "bill_due",
                        "resource_type": "bill",
                        "resource_id": b.id,
                        "action_url": "/bills",
                    }
                )

        # 3. Task deadlines
        task_cutoff = now + timedelta(hours=prefs.task_lead_hours)
        tasks = (
            await session.execute(
                select(Task).where(
                    Task.user_id == user.id,
                    Task.deleted_at.is_(None),
                    Task.status.in_(["pending", "in_progress"]),
                    Task.due_at.is_not(None),
                    Task.due_at <= task_cutoff,
                )
            )
        ).scalars().all()
        for t in tasks:
            assert t.due_at is not None
            candidates.append(
                {
                    "dedup_key": f"task_due:{t.id}:{t.due_at.date().isoformat()}",
                    "title": f"Task due: {t.title}",
                    "body": f"Priority: {t.priority}. Check your task list.",
                    "notification_type": "task_due",
                    "resource_type": "task",
                    "resource_id": t.id,
                    "action_url": "/tasks",
                }
            )

        # 4. Due Reminders
        rem_time = func.coalesce(Reminder.snoozed_until, Reminder.remind_at)
        reminders = (
            await session.execute(
                select(Reminder).where(
                    Reminder.user_id == user.id,
                    Reminder.status.in_(["scheduled", "snoozed"]),
                    rem_time <= now,
                )
            )
        ).scalars().all()
        for r in reminders:
            eff_at = (
                r.snoozed_until
                if r.status == "snoozed" and r.snoozed_until is not None
                else r.remind_at
            )
            candidates.append(
                {
                    "reminder_id": r.id,
                    "dedup_key": f"reminder_due:{r.id}:{eff_at.isoformat()}",
                    "title": f"Reminder: {r.title}",
                    "body": r.notes or "Scheduled reminder is due.",
                    "notification_type": "reminder_due",
                    "resource_type": "reminder",
                    "resource_id": r.id,
                    "action_url": "/reminders",
                }
            )
            r.sent_at = now
            r.snoozed_until = None
            if r.recurrence_rule != "none":
                r.remind_at = advance_reminder_datetime(
                    r.remind_at, r.recurrence_rule, tz_name
                )
                r.status = "scheduled"
            else:
                r.status = "sent"

        # 5. Upcoming Calendar Events
        max_event_cutoff = now + timedelta(minutes=10080)
        events = (
            await session.execute(
                select(Event).where(
                    Event.user_id == user.id,
                    Event.deleted_at.is_(None),
                    Event.starts_at > now,
                    Event.starts_at <= max_event_cutoff,
                )
            )
        ).scalars().all()
        for ev in events:
            lead_mins = (
                ev.reminder_minutes_before
                if ev.reminder_minutes_before is not None
                else prefs.event_lead_minutes
            )
            if ev.starts_at <= now + timedelta(minutes=lead_mins):
                candidates.append(
                    {
                        "dedup_key": f"event_upcoming:{ev.id}:{ev.starts_at.isoformat()}",
                        "title": f"Upcoming event: {ev.title}",
                        "body": ev.location or "Scheduled on your LifeOS calendar.",
                        "notification_type": "event_upcoming",
                        "resource_type": "event",
                        "resource_id": ev.id,
                        "action_url": "/calendar",
                    }
                )

        # 6. Confirmed Document Expiry Dates
        doc_cutoff = today_local + timedelta(days=prefs.reminder_lead_days)
        docs = (
            await session.execute(
                select(Document).where(
                    Document.user_id == user.id,
                    Document.deleted_at.is_(None),
                    Document.extraction_status == "confirmed",
                    Document.expiry_date.is_not(None),
                    Document.expiry_date >= today_local,
                    Document.expiry_date <= doc_cutoff,
                )
            )
        ).scalars().all()
        for d in docs:
            assert d.expiry_date is not None
            candidates.append(
                {
                    "dedup_key": f"doc_expiry:{d.id}:{d.expiry_date.isoformat()}",
                    "title": f"Document expiring: {d.title}",
                    "body": f"Expires on {d.expiry_date.isoformat()}.",
                    "notification_type": "document_expiry",
                    "resource_type": "document",
                    "resource_id": d.id,
                    "action_url": f"/vault/{d.id}",
                }
            )

        for item in candidates:
            notif = await notif_repo.create_idempotent(
                user_id=user.id,
                reminder_id=item.get("reminder_id"),
                dedup_key=item["dedup_key"],
                title=item["title"][:200],
                body=item["body"],
                notification_type=item["notification_type"],
                resource_type=item["resource_type"],
                resource_id=item["resource_id"],
                action_url=item["action_url"],
                in_app_status=in_app_status,
                email_status=email_status,
                push_status=push_status,
            )
            if notif is not None:
                created_count += 1
                if email_status == "pending" or push_status == "pending":
                    await job_repo.enqueue(
                        user_id=user.id,
                        job_type="dispatch_notification",
                        payload={"notification_id": str(notif.id)},
                        run_after=run_after,
                    )

    await session.commit()
    return created_count


async def process_notification_job(
    *,
    session: AsyncSession,
    job: BackgroundJob,
    email_provider: EmailProvider,
    push_provider: PushProvider,
) -> None:
    """Dispatch email and Web Push channels for a claimed notification job."""
    notif_repo = NotificationRepository(session)
    job_repo = JobRepository(session)
    user_repo = UserRepository(session)

    raw_notif_id = job.payload.get("notification_id")
    if not raw_notif_id:
        await job_repo.mark_failed_or_retry(job, error_message="Missing notification_id")
        await session.commit()
        return

    notif = await notif_repo.get_by_id_unscoped(UUID(str(raw_notif_id)))
    if notif is None:
        await job_repo.mark_completed(job)
        await session.commit()
        return

    user = await user_repo.get_by_id(notif.user_id)
    if user is None or not user.is_active or user.deleted_at is not None:
        await job_repo.mark_completed(job)
        await session.commit()
        return

    prefs = user.preferences
    now = utc_now()
    if is_within_quiet_hours(
        now_utc=now,
        timezone_name=prefs.timezone,
        quiet_enabled=prefs.quiet_hours_enabled,
        quiet_start=prefs.quiet_hours_start,
        quiet_end=prefs.quiet_hours_end,
    ):
        job.status = "queued"
        job.attempts = max(job.attempts - 1, 0)
        job.locked_at = None
        job.run_after = next_quiet_hours_end_utc(
            now_utc=now,
            timezone_name=prefs.timezone,
            quiet_start=prefs.quiet_hours_start or "22:00",
            quiet_end=prefs.quiet_hours_end or "07:00",
        )
        await session.commit()
        return

    transient_errors: list[str] = []

    if notif.email_status == "pending":
        if not prefs.email_notifications_enabled:
            notif.email_status = "disabled"
        else:
            html_body, text_body = render_notification_email(
                title=notif.title, body=notif.body
            )
            try:
                await email_provider.send_email(
                    to_email=user.email,
                    subject=notif.title,
                    html_body=html_body,
                    text_body=text_body,
                )
                notif.email_status = "sent"
            except EmailUnavailableError as exc:
                transient_errors.append(str(exc))

    if notif.push_status == "pending":
        if not prefs.push_notifications_enabled:
            notif.push_status = "disabled"
        else:
            subs = await notif_repo.list_push_subscriptions(user.id, active_only=True)
            if not subs:
                notif.push_status = "skipped"
            else:
                sent_any = False
                push_err: str | None = None
                for sub in subs:
                    try:
                        await push_provider.send_push(
                            endpoint=sub.endpoint,
                            p256dh_key=sub.p256dh_key,
                            auth_key=sub.auth_key,
                            title=notif.title,
                            body=notif.body,
                            action_url=notif.action_url,
                        )
                        sent_any = True
                    except PushSubscriptionExpiredError:
                        sub.is_active = False
                    except PushUnavailableError as exc:
                        push_err = str(exc)

                if sent_any:
                    notif.push_status = "sent"
                elif push_err:
                    transient_errors.append(push_err)
                else:
                    # All subscriptions were expired (410/404)
                    notif.push_status = "skipped"

    if transient_errors:
        err_summary = "; ".join(transient_errors)[:300]
        will_retry = await job_repo.mark_failed_or_retry(job, error_message=err_summary)
        if not will_retry:
            if notif.email_status == "pending":
                notif.email_status = "failed"
            if notif.push_status == "pending":
                notif.push_status = "failed"
    else:
        await job_repo.mark_completed(job)

    await session.commit()


async def run_notification_dispatch_batch(
    *,
    session: AsyncSession,
    email_provider: EmailProvider,
    push_provider: PushProvider,
    batch_size: int = 10,
) -> int:
    """Claim and dispatch up to `batch_size` queued dispatch_notification jobs."""
    job_repo = JobRepository(session)
    jobs = await job_repo.claim_due_jobs(
        batch_size=batch_size, job_type="dispatch_notification"
    )
    await session.commit()

    for job in jobs:
        await process_notification_job(
            session=session,
            job=job,
            email_provider=email_provider,
            push_provider=push_provider,
        )
    return len(jobs)
