from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dates import today_in_tz
from app.core.email import EmailUnavailableError
from app.core.push import PushSubscriptionExpiredError, PushUnavailableError
from app.models.background_job import BackgroundJob
from app.models.document import Document
from app.models.notification import Notification
from app.models.push_subscription import PushSubscription
from app.workers.notification_pipeline import (
    run_notification_dispatch_batch,
    schedule_due_notifications,
)
from tests.conftest import make_hs256_token


class MockEmailProvider:
    def __init__(self, *, should_fail: bool = False) -> None:
        self.should_fail = should_fail
        self.sent: list[dict[str, str]] = []

    async def send_email(
        self, *, to_email: str, subject: str, html_body: str, text_body: str
    ) -> str:
        if self.should_fail:
            raise EmailUnavailableError("Resend 503")
        self.sent.append({"to": to_email, "subject": subject, "html": html_body, "text": text_body})
        return "email_123"


class MockPushProvider:
    def __init__(self, *, mode: str = "ok") -> None:
        self.mode = mode
        self.sent: list[dict[str, str]] = []

    async def send_push(
        self,
        *,
        endpoint: str,
        p256dh_key: str,
        auth_key: str,
        title: str,
        body: str,
        action_url: str | None = None,
    ) -> None:
        del p256dh_key, auth_key, action_url
        if self.mode == "expired":
            raise PushSubscriptionExpiredError("410 Gone")
        if self.mode == "fail":
            raise PushUnavailableError("Push 503")
        self.sent.append({"endpoint": endpoint, "title": title, "body": body})


@pytest.mark.asyncio
async def test_notification_preferences_and_push_subscriptions(client: AsyncClient) -> None:
    user_a = uuid4()
    user_b = uuid4()
    tok_a = make_hs256_token(user_id=user_a, email="na@example.com")
    tok_b = make_hs256_token(user_id=user_b, email="nb@example.com")
    headers_a = {"Authorization": f"Bearer {tok_a}"}
    headers_b = {"Authorization": f"Bearer {tok_b}"}

    # Default preferences
    pref = await client.get("/api/v1/notification-preferences", headers=headers_a)
    assert pref.status_code == 200
    assert pref.json()["timezone"] == "Asia/Kolkata"
    assert pref.json()["push_notifications_enabled"] is False

    # Invalid timezone rejected
    bad_tz = await client.patch(
        "/api/v1/notification-preferences",
        headers=headers_a,
        json={"timezone": "Mars/Olympus"},
    )
    assert bad_tz.status_code == 422

    # Valid update
    upd = await client.patch(
        "/api/v1/notification-preferences",
        headers=headers_a,
        json={
            "push_notifications_enabled": True,
            "bill_lead_days": 5,
            "quiet_hours_enabled": True,
            "quiet_hours_start": "22:30",
            "quiet_hours_end": "06:30",
        },
    )
    assert upd.status_code == 200
    assert upd.json()["bill_lead_days"] == 5
    assert upd.json()["quiet_hours_enabled"] is True

    # Register push subscription
    sub_resp = await client.post(
        "/api/v1/push-subscriptions",
        headers=headers_a,
        json={
            "endpoint": "https://push.example.com/sub/123",
            "keys": {"p256dh": "BTestP256dhKeyValue123456", "auth": "AuthSecret123"},
        },
    )
    assert sub_resp.status_code == 201
    sub_id = sub_resp.json()["id"]

    # User B cannot delete User A's subscription
    assert (
        await client.delete(f"/api/v1/push-subscriptions/{sub_id}", headers=headers_b)
    ).status_code == 404
    assert (
        await client.delete(f"/api/v1/push-subscriptions/{sub_id}", headers=headers_a)
    ).status_code == 204


@pytest.mark.asyncio
async def test_scheduler_dedup_worker_restart_dispatch_and_notification_center(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    user_id = uuid4()
    other_user = uuid4()
    tok = make_hs256_token(user_id=user_id, email="sched@example.com")
    headers = {"Authorization": f"Bearer {tok}"}
    headers_other = {
        "Authorization": f"Bearer {make_hs256_token(user_id=other_user, email='other@example.com')}"
    }

    # Enable push and disable quiet hours for immediate dispatch
    await client.patch(
        "/api/v1/notification-preferences",
        headers=headers,
        json={"push_notifications_enabled": True, "quiet_hours_enabled": False},
    )
    await client.post(
        "/api/v1/push-subscriptions",
        headers=headers,
        json={
            "endpoint": "https://push.example.com/sub/active",
            "keys": {"p256dh": "BTestP256dhKeyValue123456", "auth": "AuthSecret123"},
        },
    )

    now = datetime.now(UTC)
    today_ist = today_in_tz("Asia/Kolkata", now)

    # Create bill, task, due reminder, upcoming event, and confirmed expiring document
    await client.post(
        "/api/v1/bills",
        headers=headers,
        json={
            "title": "Electricity Bill",
            "amount": "1200.00",
            "due_date": (today_ist + timedelta(days=1)).isoformat(),
        },
    )
    await client.post(
        "/api/v1/tasks",
        headers=headers,
        json={"title": "File TDS", "due_at": (now + timedelta(hours=2)).isoformat()},
    )
    await client.post(
        "/api/v1/reminders",
        headers=headers,
        json={"title": "Take Medicine", "remind_at": (now - timedelta(minutes=1)).isoformat()},
    )
    await client.post(
        "/api/v1/events",
        headers=headers,
        json={"title": "Dentist Visit", "starts_at": (now + timedelta(minutes=30)).isoformat()},
    )
    db_session.add(
        Document(
            user_id=user_id,
            title="Passport Renewal",
            original_filename="pass.pdf",
            mime_type="application/pdf",
            file_size_bytes=512,
            storage_key=f"{user_id}/p1/original.pdf",
            sha256_hash="a" * 64,
            document_type="id_reference",
            extraction_status="confirmed",
            expiry_date=today_ist + timedelta(days=1),
        )
    )
    await db_session.commit()

    # First scheduler run creates 5 notifications
    created_1 = await schedule_due_notifications(session=db_session, now_utc=now)
    assert created_1 == 5

    # Simulated worker restart: second scheduler run creates 0 duplicates!
    created_2 = await schedule_due_notifications(session=db_session, now_utc=now)
    assert created_2 == 0

    # Dispatch email & push
    email_mock = MockEmailProvider()
    push_mock = MockPushProvider()
    dispatched = await run_notification_dispatch_batch(
        session=db_session,
        email_provider=email_mock,
        push_provider=push_mock,
        batch_size=20,
    )
    assert dispatched == 5
    assert len(email_mock.sent) == 5
    assert len(push_mock.sent) == 5

    # Unread count & notification center operations
    unread_resp = await client.get("/api/v1/notifications/unread-count", headers=headers)
    assert unread_resp.json()["unread_count"] == 5

    list_resp = await client.get("/api/v1/notifications", headers=headers)
    items = list_resp.json()["items"]
    assert items[0]["email_status"] == "sent"
    assert items[0]["push_status"] == "sent"

    first_id = items[0]["id"]
    # Cross-user access blocked
    assert (
        await client.patch(f"/api/v1/notifications/{first_id}/read", headers=headers_other)
    ).status_code == 404

    # Mark one read, dismiss one, mark all read
    read_one = await client.patch(f"/api/v1/notifications/{first_id}/read", headers=headers)
    assert read_one.json()["status"] == "read"

    await client.delete(f"/api/v1/notifications/{items[1]['id']}", headers=headers)
    assert (await client.get("/api/v1/notifications/unread-count", headers=headers)).json()[
        "unread_count"
    ] == 3

    await client.post("/api/v1/notifications/read-all", headers=headers)
    assert (await client.get("/api/v1/notifications/unread-count", headers=headers)).json()[
        "unread_count"
    ] == 0


@pytest.mark.asyncio
async def test_disabled_channels_expired_push_cleanup_and_dead_letter_retries(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    user_id = uuid4()
    tok = make_hs256_token(user_id=user_id, email="dlq@example.com")
    headers = {"Authorization": f"Bearer {tok}"}

    # Enable push, disable email
    await client.patch(
        "/api/v1/notification-preferences",
        headers=headers,
        json={"email_notifications_enabled": False, "push_notifications_enabled": True},
    )
    sub_resp = await client.post(
        "/api/v1/push-subscriptions",
        headers=headers,
        json={
            "endpoint": "https://push.example.com/sub/expired",
            "keys": {"p256dh": "BTestP256dhKeyValue123456", "auth": "AuthSecret123"},
        },
    )
    sub_id = sub_resp.json()["id"]

    now = datetime.now(UTC)
    await client.post(
        "/api/v1/reminders",
        headers=headers,
        json={"title": "Expired Sub Test", "remind_at": (now - timedelta(minutes=1)).isoformat()},
    )
    await schedule_due_notifications(session=db_session, now_utc=now)

    # Disabled email provider must NOT be called; expired push marks subscription inactive
    email_mock = MockEmailProvider()
    push_expired = MockPushProvider(mode="expired")
    await run_notification_dispatch_batch(
        session=db_session,
        email_provider=email_mock,
        push_provider=push_expired,
    )
    assert len(email_mock.sent) == 0

    sub_row = (
        await db_session.execute(select(PushSubscription).where(PushSubscription.id == sub_id))
    ).scalar_one()
    assert sub_row.is_active is False

    # Now test dead-letter when email fails and max_attempts=1
    await client.patch(
        "/api/v1/notification-preferences",
        headers=headers,
        json={"email_notifications_enabled": True, "push_notifications_enabled": False},
    )
    await client.post(
        "/api/v1/reminders",
        headers=headers,
        json={"title": "Dead Letter Test", "remind_at": (now - timedelta(minutes=1)).isoformat()},
    )
    await schedule_due_notifications(session=db_session, now_utc=now)

    job = (
        await db_session.execute(
            select(BackgroundJob)
            .where(
                BackgroundJob.user_id == user_id,
                BackgroundJob.job_type == "dispatch_notification",
                BackgroundJob.status == "queued",
            )
        )
    ).scalar_one()
    job.max_attempts = 1
    await db_session.commit()

    await run_notification_dispatch_batch(
        session=db_session,
        email_provider=MockEmailProvider(should_fail=True),
        push_provider=MockPushProvider(),
    )

    await db_session.refresh(job)
    assert job.status == "dead_letter"
    notif = (
        await db_session.execute(
            select(Notification).where(Notification.id == job.payload["notification_id"])
        )
    ).scalar_one()
    assert notif.email_status == "failed"
