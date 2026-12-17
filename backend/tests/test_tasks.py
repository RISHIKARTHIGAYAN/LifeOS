from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from httpx import AsyncClient

from tests.conftest import make_hs256_token


@pytest.mark.asyncio
async def test_tasks_require_authentication(client: AsyncClient) -> None:
    resp = await client.get("/api/v1/tasks")
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_task_crud_search_filter_sort_and_lifecycle(client: AsyncClient) -> None:
    token = make_hs256_token(user_id=uuid4(), email="tasks@example.com")
    headers = {"Authorization": f"Bearer {token}"}

    # Create overdue task
    past_due = (datetime.now(UTC) - timedelta(days=2)).isoformat()
    create_overdue = await client.post(
        "/api/v1/tasks",
        headers=headers,
        json={
            "title": "Submit electricity reading",
            "description": "Upload meter photo",
            "priority": "high",
            "due_at": past_due,
        },
    )
    assert create_overdue.status_code == 201
    overdue_task = create_overdue.json()
    assert overdue_task["is_overdue"] is True
    assert overdue_task["priority"] == "high"

    # Create upcoming task with date-only input
    create_upcoming = await client.post(
        "/api/v1/tasks",
        headers=headers,
        json={
            "title": "Renew gym membership",
            "priority": "low",
            "due_date": "2099-01-15",
        },
    )
    assert create_upcoming.status_code == 201
    upcoming_task = create_upcoming.json()
    assert upcoming_task["has_due_time"] is False
    assert upcoming_task["is_overdue"] is False

    # Filter overdue + search
    overdue_resp = await client.get("/api/v1/tasks?timeframe=overdue", headers=headers)
    assert overdue_resp.status_code == 200
    assert overdue_resp.json()["total"] == 1
    assert overdue_resp.json()["items"][0]["id"] == overdue_task["id"]

    search_resp = await client.get("/api/v1/tasks?q=gym", headers=headers)
    assert search_resp.status_code == 200
    assert search_resp.json()["total"] == 1
    assert search_resp.json()["items"][0]["id"] == upcoming_task["id"]

    # Sort by priority desc
    sorted_resp = await client.get(
        "/api/v1/tasks?sort_by=priority&sort_order=desc", headers=headers
    )
    assert [t["priority"] for t in sorted_resp.json()["items"]] == ["high", "low"]

    # Complete then reopen task
    complete_resp = await client.patch(
        f"/api/v1/tasks/{overdue_task['id']}",
        headers=headers,
        json={"status": "completed"},
    )
    assert complete_resp.status_code == 200
    assert complete_resp.json()["status"] == "completed"
    assert complete_resp.json()["completed_at"] is not None
    assert complete_resp.json()["is_overdue"] is False

    reopen_resp = await client.patch(
        f"/api/v1/tasks/{overdue_task['id']}",
        headers=headers,
        json={"status": "pending"},
    )
    assert reopen_resp.status_code == 200
    assert reopen_resp.json()["completed_at"] is None
    assert reopen_resp.json()["is_overdue"] is True

    # Soft delete
    del_resp = await client.delete(f"/api/v1/tasks/{overdue_task['id']}", headers=headers)
    assert del_resp.status_code == 204
    get_deleted = await client.get(f"/api/v1/tasks/{overdue_task['id']}", headers=headers)
    assert get_deleted.status_code == 404


@pytest.mark.asyncio
async def test_task_cross_user_isolation_and_validation(client: AsyncClient) -> None:
    token_a = make_hs256_token(user_id=uuid4(), email="a@example.com")
    token_b = make_hs256_token(user_id=uuid4(), email="b@example.com")

    # Invalid blank title
    bad_resp = await client.post(
        "/api/v1/tasks",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"title": "   "},
    )
    assert bad_resp.status_code == 422

    created = await client.post(
        "/api/v1/tasks",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"title": "Private Task A"},
    )
    task_id = created.json()["id"]

    # User B cannot read, update, or delete User A's task
    for method in ("GET", "PATCH", "DELETE"):
        kwargs = {"json": {"title": "Hijacked"}} if method == "PATCH" else {}
        resp = await client.request(
            method,
            f"/api/v1/tasks/{task_id}",
            headers={"Authorization": f"Bearer {token_b}"},
            **kwargs,
        )
        assert resp.status_code == 404
