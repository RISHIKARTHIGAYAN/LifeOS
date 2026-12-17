from datetime import UTC, date, datetime

from app.core.dates import (
    add_months_clamped,
    advance_bill_due_date,
    advance_reminder_datetime,
    compute_bill_effective_status,
    day_bounds_utc,
    today_in_tz,
)


def test_monthly_end_of_month_anchor_preservation() -> None:
    anchor = date(2026, 1, 31)
    feb = advance_bill_due_date(anchor, "monthly", anchor_day=anchor.day)
    assert feb == date(2026, 2, 28)

    mar = advance_bill_due_date(feb, "monthly", anchor_day=anchor.day)
    assert mar == date(2026, 3, 31)

    apr = advance_bill_due_date(mar, "monthly", anchor_day=anchor.day)
    assert apr == date(2026, 4, 30)


def test_leap_year_monthly_and_yearly_recurrence() -> None:
    jan_leap = date(2024, 1, 31)
    feb_leap = advance_bill_due_date(jan_leap, "monthly", anchor_day=31)
    assert feb_leap == date(2024, 2, 29)

    # Yearly from leap day 2024-02-29 -> 2025-02-28 -> ... -> 2028-02-29
    y1 = advance_bill_due_date(date(2024, 2, 29), "yearly", anchor_day=29)
    assert y1 == date(2025, 2, 28)
    y2 = advance_bill_due_date(y1, "yearly", anchor_day=29)
    y3 = advance_bill_due_date(y2, "yearly", anchor_day=29)
    y4 = advance_bill_due_date(y3, "yearly", anchor_day=29)
    assert y4 == date(2028, 2, 29)


def test_quarterly_weekly_and_one_time_recurrence() -> None:
    assert advance_bill_due_date(date(2026, 11, 30), "quarterly", anchor_day=30) == date(
        2027, 2, 28
    )
    assert advance_bill_due_date(date(2026, 12, 28), "weekly") == date(2027, 1, 4)
    assert advance_bill_due_date(date(2026, 12, 28), "one_time") is None
    assert add_months_clamped(date(2026, 10, 31), 1) == date(2026, 11, 30)


def test_timezone_day_boundaries_ist() -> None:
    # 2026-12-12 19:00 UTC is already 2026-12-13 00:30 in Asia/Kolkata (+05:30)
    utc_instant = datetime(2026, 12, 12, 19, 0, tzinfo=UTC)
    assert today_in_tz("UTC", utc_instant) == date(2026, 12, 12)
    assert today_in_tz("Asia/Kolkata", utc_instant) == date(2026, 12, 13)

    start_utc, end_utc = day_bounds_utc(date(2026, 12, 13), "Asia/Kolkata")
    assert start_utc == datetime(2026, 12, 12, 18, 30, tzinfo=UTC)
    assert end_utc == datetime(2026, 12, 13, 18, 30, tzinfo=UTC)


def test_reminder_recurrence_preserves_wall_clock_across_dst() -> None:
    # America/New_York springs forward on 2026-03-08 (EST -05:00 -> EDT -04:00)
    # 09:00 EST on 2026-03-07 = 14:00 UTC
    before_dst = datetime(2026, 3, 7, 14, 0, tzinfo=UTC)
    next_day = advance_reminder_datetime(before_dst, "daily", "America/New_York")
    # 09:00 EDT on 2026-03-08 = 13:00 UTC
    assert next_day == datetime(2026, 3, 8, 13, 0, tzinfo=UTC)


def test_compute_bill_effective_status() -> None:
    today = date(2026, 12, 12)
    assert compute_bill_effective_status(date(2026, 12, 11), "upcoming", today, 3) == "overdue"
    assert compute_bill_effective_status(date(2026, 12, 15), "upcoming", today, 3) == "due_soon"
    assert compute_bill_effective_status(date(2026, 12, 16), "upcoming", today, 3) == "upcoming"
    assert compute_bill_effective_status(date(2026, 12, 1), "paused", today, 3) == "paused"
    assert compute_bill_effective_status(date(2026, 12, 1), "paid", today, 3) == "paid"
