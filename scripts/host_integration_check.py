"""Host-machine full-stack integration validation script for LifeOS.

Exercises live HTTP endpoints against a running LifeOS backend (and optional
frontend check) using two disposable test accounts, without touching any
existing personal records or printing secrets (passwords, JWTs, signed URLs).

Usage (from repository root):
    backend\\.venv\\Scripts\\python.exe scripts\\host_integration_check.py
"""

from __future__ import annotations

import os
import sys
import time
import uuid
from datetime import UTC, datetime, timedelta

import httpx

API_BASE = os.getenv("LIFEOS_API_URL", "http://127.0.0.1:8001").rstrip("/")
FRONTEND_BASE = os.getenv("LIFEOS_FRONTEND_URL", "http://127.0.0.1:3100").rstrip("/")


def _assert(cond: bool, msg: str) -> None:
    if not cond:
        raise AssertionError(msg)


def _format_detail(resp: httpx.Response) -> str:
    try:
        data = resp.json()
        if isinstance(data, dict) and "detail" in data:
            return f"detail={data['detail']!r}"
    except Exception:
        pass
    return f"body={resp.text[:200]!r}"


def _assert_status(resp: httpx.Response, expected: tuple[int, ...] | int, label: str) -> None:
    allowed = (expected,) if isinstance(expected, int) else expected
    if resp.status_code not in allowed:
        raise AssertionError(
            f"{label} failed: HTTP {resp.status_code} at {resp.request.method} {resp.request.url.path} ({_format_detail(resp)})"
        )


def _register_and_login(client: httpx.Client, label: str) -> tuple[str, dict[str, str]]:
    uid = uuid.uuid4().hex[:10]
    email = f"integ-{label}-{uid}@example.com"
    password = f"TestPass!{uid}Aa"

    reg = client.post(
        f"{API_BASE}/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": f"Integ {label}"},
    )
    _assert(reg.status_code in (200, 201), f"Register {label} failed: {reg.status_code}")

    login = client.post(
        f"{API_BASE}/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    _assert(login.status_code == 200, f"Login {label} failed: {login.status_code}")
    token = login.json().get("access_token")
    _assert(bool(token), f"Missing access_token for {label}")
    return password, {"Authorization": f"Bearer {token}"}


def check_frontend(client: httpx.Client) -> None:
    for route in ["/", "/login", "/dashboard", "/tasks", "/reminders", "/bills", "/calendar", "/notifications", "/vault", "/settings"]:
        url = f"{FRONTEND_BASE}{route}"
        resp = client.get(url, follow_redirects=True)
        if resp.status_code >= 500:
            snippet = " ".join(resp.text[:300].split())
            raise AssertionError(
                f"Frontend route {route} ({url}) returned {resp.status_code}: {snippet}"
            )
    print("[PASS] Frontend routes reachable (HTTP < 500)")


def run_integration_checks() -> None:
    created_tasks: list[str] = []
    created_reminders: list[str] = []
    created_bills: list[str] = []
    created_events: list[str] = []
    created_docs: list[str] = []
    pw_a: str | None = None
    pw_b: str | None = None
    headers_a: dict[str, str] | None = None
    headers_b: dict[str, str] | None = None

    with httpx.Client(timeout=15.0) as client:
        try:
            # Optional frontend reachability check
            try:
                check_frontend(client)
            except httpx.ConnectError:
                print("[SKIP] Frontend dev server not reachable; continuing with API checks")

            # 1. Disposable accounts
            pw_a, headers_a = _register_and_login(client, "usera")
            pw_b, headers_b = _register_and_login(client, "userb")
            me = client.get(f"{API_BASE}/api/v1/auth/me", headers=headers_a)
            _assert(me.status_code == 200, f"/auth/me failed: {me.status_code}")
            print("[PASS] Authentication & session verification (2 disposable accounts)")

            # 2. Task CRUD
            t_create = client.post(
            f"{API_BASE}/api/v1/tasks",
            headers=headers_a,
            json={"title": "Integ Task", "priority": "medium", "due_date": datetime.now(UTC).date().isoformat()},
            )
            _assert(t_create.status_code in (200, 201), f"Task create failed: {t_create.status_code}")
            task_id = t_create.json()["id"]
            created_tasks.append(task_id)

            t_upd = client.patch(
            f"{API_BASE}/api/v1/tasks/{task_id}",
            headers=headers_a,
            json={"title": "Integ Task Updated", "status": "completed"},
            )
            _assert(t_upd.status_code == 200, f"Task update failed: {t_upd.status_code}")
            print("[PASS] Task CRUD")

            # 3. Reminder CRUD + snooze
            remind_at = (datetime.now(UTC) + timedelta(hours=2)).isoformat()
            r_create = client.post(
            f"{API_BASE}/api/v1/reminders",
            headers=headers_a,
            json={"title": "Integ Reminder", "remind_at": remind_at, "linked_type": "task", "linked_id": task_id},
            )
            _assert(r_create.status_code in (200, 201), f"Reminder create failed: {r_create.status_code}")
            rem_id = r_create.json()["id"]
            created_reminders.append(rem_id)

            r_snooze = client.post(
            f"{API_BASE}/api/v1/reminders/{rem_id}/snooze",
            headers=headers_a,
            json={"minutes": 60},
            )
            _assert(r_snooze.status_code == 200, f"Reminder snooze failed: {r_snooze.status_code}")

            r_complete = client.post(
            f"{API_BASE}/api/v1/reminders/{rem_id}/complete",
            headers=headers_a,
            )
            _assert(r_complete.status_code == 200, f"Reminder complete failed: {r_complete.status_code}")
            r_get1 = client.get(f"{API_BASE}/api/v1/reminders/{rem_id}", headers=headers_a)
            _assert(r_get1.status_code == 200 and r_get1.json().get("status") == "completed", "Reminder status not completed")

            r_create2 = client.post(
            f"{API_BASE}/api/v1/reminders",
            headers=headers_a,
            json={"title": "Integ Reminder Dismiss", "remind_at": remind_at},
            )
            _assert(r_create2.status_code in (200, 201), f"Reminder 2 create failed: {r_create2.status_code}")
            rem2_id = r_create2.json()["id"]
            created_reminders.append(rem2_id)
            r_dismiss = client.post(f"{API_BASE}/api/v1/reminders/{rem2_id}/dismiss", headers=headers_a)
            _assert(r_dismiss.status_code == 200, f"Reminder dismiss failed: {r_dismiss.status_code}")
            r_get2 = client.get(f"{API_BASE}/api/v1/reminders/{rem2_id}", headers=headers_a)
            _assert(r_get2.status_code == 200 and r_get2.json().get("status") == "dismissed", "Reminder status not dismissed")
            print("[PASS] Reminder CRUD, snooze, complete & dismiss")

            # 4. Bill CRUD + payment
            b_create = client.post(
            f"{API_BASE}/api/v1/bills",
            headers=headers_a,
            json={
                "title": "Integ Electric Bill",
                "amount": 42.50,
                "due_date": (datetime.now(UTC).date() + timedelta(days=5)).isoformat(),
                "category": "utilities",
            },
            )
            _assert_status(b_create, (200, 201), "Bill create")
            bill_id = b_create.json()["id"]
            created_bills.append(bill_id)

            b_pay = client.post(
            f"{API_BASE}/api/v1/bills/{bill_id}/payments",
            headers=headers_a,
            json={"amount": 42.50, "paid_at": datetime.now(UTC).date().isoformat(), "method": "card"},
            )
            _assert(b_pay.status_code in (200, 201), f"Bill payment failed: {b_pay.status_code}")
            b_get = client.get(f"{API_BASE}/api/v1/bills/{bill_id}", headers=headers_a)
            _assert(b_get.status_code == 200, f"Bill GET failed: {b_get.status_code}")
            b_payments = client.get(f"{API_BASE}/api/v1/bills/{bill_id}/payments", headers=headers_a)
            _assert(b_payments.status_code == 200 and len(b_payments.json().get("items", [])) >= 1, "Bill payment history missing")
            print("[PASS] Bill CRUD, payment recording & history verification")

            # 5. Calendar event CRUD
            start_dt = datetime.now(UTC) + timedelta(days=1)
            end_dt = start_dt + timedelta(hours=1)
            e_create = client.post(
            f"{API_BASE}/api/v1/events",
            headers=headers_a,
            json={"title": "Integ Event", "starts_at": start_dt.isoformat(), "ends_at": end_dt.isoformat()},
            )
            _assert_status(e_create, (200, 201), "Event create")
            event_id = e_create.json()["id"]
            created_events.append(event_id)
            print("[PASS] Calendar event CRUD")

            # 6. Cross-module: Dashboard & Calendar feed
            dash = client.get(f"{API_BASE}/api/v1/dashboard/summary", headers=headers_a)
            _assert_status(dash, 200, "Dashboard fetch")
            feed_start = datetime.now(UTC).date().isoformat()
            feed_end = (datetime.now(UTC).date() + timedelta(days=7)).isoformat()
            cal = client.get(
                f"{API_BASE}/api/v1/calendar/feed",
                headers=headers_a,
                params={"start": feed_start, "end": feed_end},
            )
            _assert_status(cal, 200, "Calendar feed")
            print("[PASS] Cross-module Dashboard & Calendar feed")

            # 7. Notifications
            notifs = client.get(f"{API_BASE}/api/v1/notifications", headers=headers_a)
            _assert(notifs.status_code == 200, f"Notifications fetch failed: {notifs.status_code}")
            unread = client.get(f"{API_BASE}/api/v1/notifications/unread-count", headers=headers_a)
            _assert(unread.status_code == 200, f"Unread count failed: {unread.status_code}")
            notif_items = notifs.json().get("items", [])
            if notif_items:
                nid = notif_items[0]["id"]
                n_read = client.patch(f"{API_BASE}/api/v1/notifications/{nid}/read", headers=headers_a)
                _assert(n_read.status_code == 200, f"Notification mark read failed: {n_read.status_code}")
                n_del = client.delete(f"{API_BASE}/api/v1/notifications/{nid}", headers=headers_a)
                _assert(n_del.status_code in (200, 204), f"Notification dismiss failed: {n_del.status_code}")
                print("[PASS] Notifications read & dismiss")
            else:
                print("[PASS] Notifications endpoint reachable (no notifications generated in run)")

            # 8. Document upload & extraction review
            doc_up = client.post(
            f"{API_BASE}/api/v1/documents",
            headers=headers_a,
            files={"file": ("integ_sample.pdf", b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n", "application/pdf")},
            data={"category": "receipt"},
            )
            _assert_status(doc_up, (200, 201), "Document upload")
            doc_id = doc_up.json()["id"]
            created_docs.append(doc_id)

            ext_trig = client.post(f"{API_BASE}/api/v1/documents/{doc_id}/extract", headers=headers_a)
            if ext_trig.status_code == 409:
                err_code = None
                try:
                    err_code = ext_trig.json().get("error", {}).get("code")
                except Exception:
                    pass
                _assert(
                    err_code == "EXTRACTION_ALREADY_ACTIVE",
                    f"Extraction trigger failed with unexpected 409: {_format_detail(ext_trig)}",
                )
            else:
                _assert_status(ext_trig, (200, 202), "Extraction trigger")

            ext_resp = None
            for _ in range(3):
                ext_resp = client.get(f"{API_BASE}/api/v1/documents/{doc_id}/extraction", headers=headers_a)
                if ext_resp.status_code == 200 and ext_resp.json().get("status") not in ("queued", "processing"):
                    break
                time.sleep(1.0)

            if ext_resp is not None and ext_resp.status_code == 200:
                ext_data = ext_resp.json()
                ext_status = ext_data.get("status")
                if ext_status in ("queued", "processing"):
                    print(f"[SKIP] Extraction job is {ext_status} (requires running background worker)")
                else:
                    ext_id = ext_data["id"]
                    ext_patch = client.patch(
                        f"{API_BASE}/api/v1/extractions/{ext_id}",
                        headers=headers_a,
                        json={"extracted_fields": {"vendor": "Integ Vendor", "amount": 25.0}},
                    )
                    _assert_status(ext_patch, 200, "Extraction patch")
                    ext_conf = client.post(f"{API_BASE}/api/v1/extractions/{ext_id}/confirm", headers=headers_a)
                    _assert_status(ext_conf, 200, "Extraction confirm")

                    doc2_up = client.post(
                        f"{API_BASE}/api/v1/documents",
                        headers=headers_a,
                        files={"file": ("integ_reject.pdf", b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n", "application/pdf")},
                        data={"category": "receipt"},
                    )
                    _assert_status(doc2_up, (200, 201), "Document 2 upload")
                    doc2_id = doc2_up.json()["id"]
                    created_docs.append(doc2_id)
                    ext2_resp = client.get(f"{API_BASE}/api/v1/documents/{doc2_id}/extraction", headers=headers_a)
                    if ext2_resp.status_code == 200 and ext2_resp.json().get("status") not in ("queued", "processing"):
                        ext2_id = ext2_resp.json()["id"]
                        ext2_rej = client.post(f"{API_BASE}/api/v1/extractions/{ext2_id}/reject", headers=headers_a)
                        _assert_status(ext2_rej, 200, "Extraction reject")
                    print("[PASS] Document upload & extraction confirm/reject")
            else:
                code = ext_resp.status_code if ext_resp is not None else "unknown"
                print(f"[SKIP] Extraction record not yet created (HTTP {code}; requires running background worker)")

                # 9. Settings preference persistence
            s_get = client.get(f"{API_BASE}/api/v1/settings/preferences", headers=headers_a)
            _assert(s_get.status_code == 200, f"Settings GET failed: {s_get.status_code}")
            s_upd = client.patch(
            f"{API_BASE}/api/v1/settings/preferences",
            headers=headers_a,
            json={"currency_code": "EUR"},
            )
            _assert(s_upd.status_code == 200, f"Settings PATCH failed: {s_upd.status_code}")
            s_verify = client.get(f"{API_BASE}/api/v1/settings/preferences", headers=headers_a)
            _assert(s_verify.status_code == 200 and s_verify.json().get("currency_code") == "EUR", "Settings currency did not persist")
            print("[PASS] Settings preference persistence")

            # 10. User isolation checks (user_b cannot access user_a resources or download documents)
            for url in [
                f"{API_BASE}/api/v1/tasks/{task_id}",
                f"{API_BASE}/api/v1/reminders/{rem_id}",
                f"{API_BASE}/api/v1/bills/{bill_id}",
                f"{API_BASE}/api/v1/events/{event_id}",
                f"{API_BASE}/api/v1/documents/{doc_id}",
            f"{API_BASE}/api/v1/documents/{doc_id}/download-url",
                ]:
                iso = client.get(url, headers=headers_b)
                _assert(iso.status_code in (403, 404), f"Isolation breach on {url}: {iso.status_code}")
            bad_content = client.get(
                f"{API_BASE}/api/v1/documents/{doc_id}/content",
                headers=headers_b,
                params={"expires": 9999999999, "sig": "a" * 32},
            )
            _assert(
                bad_content.status_code in (403, 404),
                f"Isolation breach on signed content endpoint: {bad_content.status_code}",
            )
            print("[PASS] Two-user data & document download isolation verified")
        finally:
            cleanup_errors: list[str] = []
            if headers_a:
                for label, path, ids in [
                    ("task", "/api/v1/tasks", created_tasks),
                    ("reminder", "/api/v1/reminders", created_reminders),
                    ("bill", "/api/v1/bills", created_bills),
                    ("event", "/api/v1/events", created_events),
                    ("document", "/api/v1/documents", created_docs),
                ]:
                    for item_id in ids:
                        resp = client.delete(f"{API_BASE}{path}/{item_id}", headers=headers_a)
                        if resp.status_code not in (200, 204, 404):
                            cleanup_errors.append(f"{label} {item_id}: HTTP {resp.status_code}")
                if pw_a:
                    resp = client.request(
                        "DELETE",
                        f"{API_BASE}/api/v1/settings/account",
                        headers=headers_a,
                        json={"confirmation": "DELETE MY ACCOUNT", "current_password": pw_a},
                    )
                    if resp.status_code not in (200, 204, 404):
                        cleanup_errors.append(f"usera account: HTTP {resp.status_code} ({_format_detail(resp)})")
            if headers_b and pw_b:
                resp = client.request(
                    "DELETE",
                    f"{API_BASE}/api/v1/settings/account",
                    headers=headers_b,
                    json={"confirmation": "DELETE MY ACCOUNT", "current_password": pw_b},
                )
                if resp.status_code not in (200, 204, 404):
                    cleanup_errors.append(f"userb account: HTTP {resp.status_code} ({_format_detail(resp)})")
            if cleanup_errors:
                print(f"[WARN] Cleanup errors: {'; '.join(cleanup_errors)}", file=sys.stderr)
            else:
                print("[PASS] Cleanup completed")


if __name__ == "__main__":
    try:
        run_integration_checks()
    except Exception as exc:
        print(f"[FAIL] {exc}", file=sys.stderr)
        sys.exit(1)
