from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.background_job import BackgroundJob
from tests.conftest import make_hs256_token


@pytest.mark.asyncio
async def test_reminder_crud_lifecycle_and_job_foundation(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    user_id = uuid4()
    token = make_hs256_token(user_id=user_id, email="rem@example.com")
    headers = {"Authorization": f"Bearer {token}"}

    # Create a task to link
    task_resp = await client.post(
        "/api/v1/tasks",
        headers=headers,
        json={"title": "Doctor appointment"},
    )
    task_id = task_resp.json()["id"]

    future = (datetime.now(UTC) + timedelta(hours=3)).isoformat()
    create_resp = await client.post(
        "/api/v1/reminders",
        headers=headers,
        json={
            "title": "Leave for clinic",
            "entity_type": "task",
            "entity_id": task_id,
            "remind_at": future,
            "recurrence_rule": "none",
        },
    )
    assert create_resp.status_code == 201
    reminder = create_resp.json()
    assert reminder["status"] == "scheduled"
    assert reminder["entity_id"] == task_id

    # Background job foundation row created
    jobs = (
        await db_session.execute(
            select(BackgroundJob).where(BackgroundJob.user_id == user_id)
        )
    ).scalars().all()
    assert len(jobs) == 1
    assert jobs[0].job_type == "reminder_schedule"
    assert jobs[0].status == "queued"

    # Snooze in the past fails
    past = (datetime.now(UTC) - timedelta(minutes=10)).isoformat()
    bad_snooze = await client.post(
        f"/api/v1/reminders/{reminder['id']}/snooze",
        headers=headers,
        json={"snoozed_until": past},
    )
    assert bad_snooze.status_code == 422

    # Valid snooze
    snooze_resp = await client.post(
        f"/api/v1/reminders/{reminder['id']}/snooze",
        headers=headers,
        json={"minutes": 60},
    )
    assert snooze_resp.status_code == 200
    assert snooze_resp.json()["status"] == "snoozed"
    assert snooze_resp.json()["snoozed_until"] is not None

    # Complete one-time reminder
    complete_resp = await client.post(
        f"/api/v1/reminders/{reminder['id']}/complete",
        headers=headers,
    )
    assert complete_resp.status_code == 200
    assert complete_resp.json()["status"] == "completed"

    # Snoozing completed reminder returns 409
    conflict_snooze = await client.post(
        f"/api/v1/reminders/{reminder['id']}/snooze",
        headers=headers,
        json={"minutes": 30},
    )
    assert conflict_snooze.status_code == 409


@pytest.mark.asyncio
async def test_recurring_reminder_complete_advances_and_timezone_applies(
    client: AsyncClient,
) -> None:
    token = make_hs256_token(user_id=uuid4(), email="recur_rem@example.com")
    headers = {"Authorization": f"Bearer {token}"}

    # Local 09:30 Asia/Kolkata (+05:30) = 04:00 UTC
    create_resp = await client.post(
        "/api/v1/reminders",
        headers=headers,
        json={
            "title": "Take vitamins",
            "remind_date": "2026-12-20",
            "remind_time": "09:30:00",
            "recurrence_rule": "daily",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["remind_at"].startswith("2026-12-20T04:00:00")

    # Completing recurring reminder schedules next day at 04:00 UTC
    comp_resp = await client.post(
        f"/api/v1/reminders/{created['id']}/complete",
        headers=headers,
    )
    assert comp_resp.status_code == 200
    assert comp_resp.json()["status"] == "scheduled"
    assert comp_resp.json()["remind_at"].startswith("2026-12-21T04:00:00")

    # Dismissing works cleanly
    dismiss_resp = await client.post(
        f"/api/v1/reminders/{created['id']}/dismiss",
        headers=headers,
    )
    assert dismiss_resp.status_code == 200
    assert dismiss_resp.json()["status"] == "dismissed"


@pytest.mark.asyncio
async def test_reminder_cross_user_isolation_and_linking(client: AsyncClient) -> None:
    token_a = make_hs256_token(user_id=uuid4(), email="ra@example.com")
    token_b = make_hs256_token(user_id=uuid4(), email="rb@example.com")

    task_a = await client.post(
        "/api/v1/tasks",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"title": "A private task"},
    )
    task_a_id = task_a.json()["id"]

    # User B cannot link a reminder to User A's task
    cross_link = await client.post(
        "/api/v1/reminders",
        headers={"Authorization": f"Bearer {token_b}"},
        json={
            "title": "Sneaky link",
            "entity_type": "task",
            "entity_id": task_a_id,
            "remind_date": "2026-12-30",
        },
    )
    assert cross_link.status_code == 404

    rem_a = await client.post(
        "/api/v1/reminders",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"title": "A reminder", "remind_date": "2026-12-30"},
    )
    rem_a_id = rem_a.json()["id"]

    resp_b = await client.get(
        f"/api/v1/reminders/{rem_a_id}",
        headers={"Authorization": f"Bearer {token_b}"},
    )
    assert resp_b.status_code == 404
