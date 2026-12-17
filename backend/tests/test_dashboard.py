from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from httpx import AsyncClient

from app.core.dates import today_in_tz
from tests.conftest import make_hs256_token


@pytest.mark.asyncio
async def test_dashboard_summary_aggregates_real_user_data(client: AsyncClient) -> None:
    token_a = make_hs256_token(user_id=uuid4(), email="dash_a@example.com")
    token_b = make_hs256_token(user_id=uuid4(), email="dash_b@example.com")
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    today_ist = today_in_tz("Asia/Kolkata")
    due_soon_date = (today_ist + timedelta(days=3)).isoformat()
    overdue_date = (today_ist - timedelta(days=1)).isoformat()

    # User A items
    await client.post(
        "/api/v1/tasks",
        headers=headers_a,
        json={"title": "Task Due Today", "due_date": today_ist.isoformat()},
    )
    await client.post(
        "/api/v1/tasks",
        headers=headers_a,
        json={"title": "Overdue Task", "due_date": overdue_date},
    )
    await client.post(
        "/api/v1/reminders",
        headers=headers_a,
        json={
            "title": "Upcoming Reminder",
            "remind_at": (datetime.now(UTC) + timedelta(hours=5)).isoformat(),
        },
    )
    await client.post(
        "/api/v1/bills",
        headers=headers_a,
        json={
            "title": "Internet Bill",
            "amount": "999.00",
            "due_date": due_soon_date,
        },
    )
    await client.post(
        "/api/v1/bills",
        headers=headers_a,
        json={
            "title": "Overdue Bill",
            "amount": "500.50",
            "due_date": overdue_date,
        },
    )

    # User B isolated item (must not leak into User A dashboard)
    await client.post(
        "/api/v1/bills",
        headers=headers_b,
        json={"title": "User B Rent", "amount": "25000.00", "due_date": due_soon_date},
    )

    dash_a = await client.get("/api/v1/dashboard/summary?days_ahead=7", headers=headers_a)
    assert dash_a.status_code == 200
    payload = dash_a.json()

    assert payload["timezone"] == "Asia/Kolkata"
    assert payload["currency_code"] == "INR"
    assert len(payload["attention_today"]["due_today_tasks"]) == 1
    assert len(payload["attention_today"]["overdue_tasks"]) == 1
    assert len(payload["attention_today"]["overdue_bills"]) == 1
    assert len(payload["due_soon"]["bills"]) == 1
    assert Decimal(payload["due_soon"]["totals_by_currency"]["INR"]) == Decimal("999.00")
    assert Decimal(payload["due_soon"]["overdue_totals_by_currency"]["INR"]) == Decimal("500.50")
    assert len(payload["upcoming_responsibilities"]["upcoming_reminders"]) == 1
    assert len(payload["recent_activity"]["recent_bills"]) == 2
    assert len(payload["recent_activity"]["recent_tasks"]) == 2
