from datetime import date, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from httpx import AsyncClient

from tests.conftest import make_hs256_token


@pytest.mark.asyncio
async def test_bill_crud_decimal_precision_and_immutable_payment_history(
    client: AsyncClient,
) -> None:
    token = make_hs256_token(user_id=uuid4(), email="bills@example.com")
    headers = {"Authorization": f"Bearer {token}"}

    # Create monthly bill anchored on Jan 31
    create_resp = await client.post(
        "/api/v1/bills",
        headers=headers,
        json={
            "title": "Airtel Fiber",
            "vendor_name": "Bharti Airtel",
            "category": "telecom",
            "amount": "999.45",
            "billing_cycle": "monthly",
            "due_date": "2026-01-31",
            "notes": "Home broadband",
        },
    )
    assert create_resp.status_code == 201
    bill = create_resp.json()
    assert bill["currency_code"] == "INR"
    assert bill["amount"] == "999.45"
    assert bill["next_due_date"] == "2026-01-31"

    # Pay Jan cycle -> advances to Feb 28 (2026 non-leap year)
    pay_1 = await client.post(
        f"/api/v1/bills/{bill['id']}/payments",
        headers=headers,
        json={"payment_method": "UPI", "reference_note": "UPI-001"},
    )
    assert pay_1.status_code == 201
    assert pay_1.json()["payment"]["amount"] == "999.45"
    assert pay_1.json()["bill"]["next_due_date"] == "2026-02-28"

    # Edit bill amount for future cycles -> historical payment must remain 999.45
    patch_resp = await client.patch(
        f"/api/v1/bills/{bill['id']}",
        headers=headers,
        json={"amount": "1199.55"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["amount"] == "1199.55"

    # Pay Feb cycle -> anchor day 31 restores to Mar 31!
    pay_2 = await client.post(
        f"/api/v1/bills/{bill['id']}/payments",
        headers=headers,
        json={"payment_method": "Card", "reference_note": "CARD-002"},
    )
    assert pay_2.status_code == 201
    assert pay_2.json()["bill"]["next_due_date"] == "2026-03-31"

    history_resp = await client.get(f"/api/v1/bills/{bill['id']}/payments", headers=headers)
    assert history_resp.status_code == 200
    history = history_resp.json()["items"]
    assert len(history) == 2
    amounts = {item["amount"] for item in history}
    assert amounts == {"999.45", "1199.55"}


@pytest.mark.asyncio
async def test_one_time_bill_and_summary_totals(client: AsyncClient) -> None:
    token = make_hs256_token(user_id=uuid4(), email="summary@example.com")
    headers = {"Authorization": f"Bearer {token}"}

    today = date.today()
    soon_1 = (today + timedelta(days=2)).isoformat()
    soon_2 = (today + timedelta(days=5)).isoformat()
    past = (today - timedelta(days=3)).isoformat()

    await client.post(
        "/api/v1/bills",
        headers=headers,
        json={
            "title": "Electricity",
            "amount": "1420.55",
            "billing_cycle": "one_time",
            "due_date": soon_1,
        },
    )
    await client.post(
        "/api/v1/bills",
        headers=headers,
        json={
            "title": "Water",
            "amount": "579.45",
            "billing_cycle": "monthly",
            "due_date": soon_2,
        },
    )
    overdue_resp = await client.post(
        "/api/v1/bills",
        headers=headers,
        json={
            "title": "Overdue Gas",
            "amount": "850.10",
            "billing_cycle": "one_time",
            "due_date": past,
        },
    )
    overdue_id = overdue_resp.json()["id"]

    summary_resp = await client.get("/api/v1/bills/summary?days_ahead=30", headers=headers)
    assert summary_resp.status_code == 200
    summary = summary_resp.json()
    assert Decimal(summary["upcoming_totals_by_currency"]["INR"]) == Decimal("2000.00")
    assert Decimal(summary["overdue_totals_by_currency"]["INR"]) == Decimal("850.10")
    assert summary["upcoming_count"] == 2
    assert summary["overdue_count"] == 1

    # Paying one-time bill marks it paid and blocks second payment with 409
    first_pay = await client.post(
        f"/api/v1/bills/{overdue_id}/payments", headers=headers, json={}
    )
    assert first_pay.status_code == 201
    assert first_pay.json()["bill"]["status"] == "paid"
    assert first_pay.json()["bill"]["next_due_date"] is None

    second_pay = await client.post(
        f"/api/v1/bills/{overdue_id}/payments", headers=headers, json={}
    )
    assert second_pay.status_code == 409


@pytest.mark.asyncio
async def test_bill_validation_and_cross_user_isolation(client: AsyncClient) -> None:
    token_a = make_hs256_token(user_id=uuid4(), email="ba@example.com")
    token_b = make_hs256_token(user_id=uuid4(), email="bb@example.com")

    # Negative amount rejected
    bad_amt = await client.post(
        "/api/v1/bills",
        headers={"Authorization": f"Bearer {token_a}"},
        json={
            "title": "Invalid Bill",
            "amount": "-10.00",
            "due_date": "2026-12-25",
        },
    )
    assert bad_amt.status_code == 422

    created = await client.post(
        "/api/v1/bills",
        headers={"Authorization": f"Bearer {token_a}"},
        json={
            "title": "Private Rent",
            "amount": "15000.00",
            "due_date": "2026-12-25",
        },
    )
    bill_id = created.json()["id"]

    # User B cannot view, pay, or view payments of User A's bill
    assert (
        await client.get(
            f"/api/v1/bills/{bill_id}",
            headers={"Authorization": f"Bearer {token_b}"},
        )
    ).status_code == 404
    assert (
        await client.post(
            f"/api/v1/bills/{bill_id}/payments",
            headers={"Authorization": f"Bearer {token_b}"},
            json={},
        )
    ).status_code == 404
    assert (
        await client.get(
            f"/api/v1/bills/{bill_id}/payments",
            headers={"Authorization": f"Bearer {token_b}"},
        )
    ).status_code == 404
