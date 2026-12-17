from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dates import is_within_quiet_hours, next_quiet_hours_end_utc
from app.models.document import Document
from tests.conftest import make_hs256_token


@pytest.mark.asyncio
async def test_event_crud_validation_and_cross_user_isolation(client: AsyncClient) -> None:
    user_a = uuid4()
    user_b = uuid4()
    tok_a = make_hs256_token(user_id=user_a, email="ea@example.com")
    tok_b = make_hs256_token(user_id=user_b, email="eb@example.com")
    headers_a = {"Authorization": f"Bearer {tok_a}"}
    headers_b = {"Authorization": f"Bearer {tok_b}"}

    # Unauthenticated rejected
    assert (await client.get("/api/v1/events")).status_code == 401

    # End before start rejected
    bad = await client.post(
        "/api/v1/events",
        headers=headers_a,
        json={
            "title": "Invalid range",
            "starts_at": "2026-12-20T12:00:00Z",
            "ends_at": "2026-12-20T10:00:00Z",
        },
    )
    assert bad.status_code == 422

    create_resp = await client.post(
        "/api/v1/events",
        headers=headers_a,
        json={
            "title": "Annual Health Checkup",
            "event_type": "health",
            "starts_at": "2026-12-20T04:30:00Z",
            "ends_at": "2026-12-20T05:30:00Z",
            "location": "Apollo Clinic",
            "reminder_minutes_before": 60,
        },
    )
    assert create_resp.status_code == 201
    ev = create_resp.json()
    assert ev["event_type"] == "health"

    # Search and filter
    listed = await client.get("/api/v1/events?event_type=health&q=Apollo", headers=headers_a)
    assert listed.status_code == 200
    assert listed.json()["total"] == 1

    # Update
    patched = await client.patch(
        f"/api/v1/events/{ev['id']}",
        headers=headers_a,
        json={"title": "Health Checkup Updated"},
    )
    assert patched.status_code == 200
    assert patched.json()["title"] == "Health Checkup Updated"

    # Cross-user isolation
    assert (
        await client.get(f"/api/v1/events/{ev['id']}", headers=headers_b)
    ).status_code == 404
    assert (
        await client.delete(f"/api/v1/events/{ev['id']}", headers=headers_b)
    ).status_code == 404

    # Delete
    assert (
        await client.delete(f"/api/v1/events/{ev['id']}", headers=headers_a)
    ).status_code == 204
    assert (
        await client.get(f"/api/v1/events/{ev['id']}", headers=headers_a)
    ).status_code == 404


@pytest.mark.asyncio
async def test_unified_calendar_feed_aggregation_and_filtering(
    client: AsyncClient, db_session: AsyncSession, tmp_path: Path
) -> None:
    del tmp_path
    user_a = uuid4()
    user_b = uuid4()
    tok_a = make_hs256_token(user_id=user_a, email="ca@example.com")
    tok_b = make_hs256_token(user_id=user_b, email="cb@example.com")
    headers_a = {"Authorization": f"Bearer {tok_a}"}
    headers_b = {"Authorization": f"Bearer {tok_b}"}

    # 1. Event
    await client.post(
        "/api/v1/events",
        headers=headers_a,
        json={
            "title": "Team Offsite",
            "event_type": "work",
            "starts_at": "2026-12-15T09:00:00+05:30",
        },
    )
    # 2. Task
    await client.post(
        "/api/v1/tasks",
        headers=headers_a,
        json={"title": "Submit Form 16", "due_date": "2026-12-16"},
    )
    # 3. Bill
    await client.post(
        "/api/v1/bills",
        headers=headers_a,
        json={"title": "Broadband Bill", "amount": "999.00", "due_date": "2026-12-17"},
    )
    # 4. Reminder
    await client.post(
        "/api/v1/reminders",
        headers=headers_a,
        json={"title": "Call Bank", "remind_date": "2026-12-18", "remind_time": "10:00:00"},
    )
    # 5. Confirmed Document with expiry_date (plus an unconfirmed one that MUST be excluded)
    db_session.add(
        Document(
            user_id=user_a,
            title="Car Insurance Policy",
            original_filename="ins.pdf",
            mime_type="application/pdf",
            file_size_bytes=1024,
            storage_key=f"{user_a}/doc1/original.pdf",
            sha256_hash="0" * 64,
            document_type="insurance",
            extraction_status="confirmed",
            expiry_date=date(2026, 12, 19),
        )
    )
    db_session.add(
        Document(
            user_id=user_a,
            title="Unconfirmed Draft Warranty",
            original_filename="draft.pdf",
            mime_type="application/pdf",
            file_size_bytes=1024,
            storage_key=f"{user_a}/doc2/original.pdf",
            sha256_hash="1" * 64,
            document_type="warranty",
            extraction_status="pending_review",
            expiry_date=date(2026, 12, 19),
        )
    )
    await db_session.commit()

    # User B event that must not leak
    await client.post(
        "/api/v1/events",
        headers=headers_b,
        json={"title": "User B Secret", "starts_at": "2026-12-15T09:00:00Z"},
    )

    feed = await client.get(
        "/api/v1/calendar/feed?start=2026-12-14&end=2026-12-20",
        headers=headers_a,
    )
    assert feed.status_code == 200
    items = feed.json()["items"]
    types = {item["item_type"] for item in items}
    titles = {item["title"] for item in items}

    assert types == {"event", "task", "bill", "reminder", "document"}
    assert "Expiry: Car Insurance Policy" in titles
    assert "Expiry: Unconfirmed Draft Warranty" not in titles
    assert "User B Secret" not in titles

    # Filter by item_types=bill
    bill_only = await client.get(
        "/api/v1/calendar/feed?start=2026-12-14&end=2026-12-20&item_types=bill",
        headers=headers_a,
    )
    assert bill_only.status_code == 200
    assert len(bill_only.json()["items"]) == 1
    assert bill_only.json()["items"][0]["item_type"] == "bill"

    # Range > 93 days rejected
    too_long = await client.get(
        "/api/v1/calendar/feed?start=2026-01-01&end=2026-06-01",
        headers=headers_a,
    )
    assert too_long.status_code == 422


def test_quiet_hours_overnight_calculation() -> None:
    # 2026-12-12 17:30 UTC = 23:00 IST (inside 22:00 - 07:00 IST)
    now_ist_night = datetime(2026, 12, 12, 17, 30, tzinfo=UTC)
    assert is_within_quiet_hours(
        now_utc=now_ist_night,
        timezone_name="Asia/Kolkata",
        quiet_enabled=True,
        quiet_start="22:00",
        quiet_end="07:00",
    )
    end_utc = next_quiet_hours_end_utc(
        now_utc=now_ist_night,
        timezone_name="Asia/Kolkata",
        quiet_start="22:00",
        quiet_end="07:00",
    )
    # 2026-12-13 07:00 IST = 2026-12-13 01:30 UTC
    assert end_utc == datetime(2026, 12, 13, 1, 30, tzinfo=UTC)

    # 2026-12-13 04:30 UTC = 10:00 IST (outside 22:00 - 07:00 IST)
    assert not is_within_quiet_hours(
        now_utc=now_ist_night + timedelta(hours=11),
        timezone_name="Asia/Kolkata",
        quiet_enabled=True,
        quiet_start="22:00",
        quiet_end="07:00",
    )
