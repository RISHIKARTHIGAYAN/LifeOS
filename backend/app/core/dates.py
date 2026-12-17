import calendar
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def get_zone(timezone_name: str) -> ZoneInfo:
    try:
        return ZoneInfo(timezone_name)
    except ZoneInfoNotFoundError:
        return ZoneInfo("UTC")


def utc_now() -> datetime:
    return datetime.now(UTC)


def today_in_tz(timezone_name: str, now: datetime | None = None) -> date:
    current = now or utc_now()
    if current.tzinfo is None:
        current = current.replace(tzinfo=UTC)
    return current.astimezone(get_zone(timezone_name)).date()


def day_bounds_utc(target_date: date, timezone_name: str) -> tuple[datetime, datetime]:
    """Return [start_utc, end_utc) for a local calendar date in the given timezone."""
    tz = get_zone(timezone_name)
    start_local = datetime.combine(target_date, time.min, tzinfo=tz)
    end_local = datetime.combine(target_date + timedelta(days=1), time.min, tzinfo=tz)
    return start_local.astimezone(UTC), end_local.astimezone(UTC)


def add_months_clamped(
    base_date: date,
    months: int,
    anchor_day: int | None = None,
) -> date:
    """Add calendar months, clamping to month length and preserving an anchor day when provided."""
    total_months = (base_date.month - 1) + months
    year_delta, month_zero = divmod(total_months, 12)
    target_year = base_date.year + year_delta
    target_month = month_zero + 1
    max_day = calendar.monthrange(target_year, target_month)[1]
    desired_day = anchor_day if anchor_day is not None else base_date.day
    return date(target_year, target_month, min(desired_day, max_day))


def advance_bill_due_date(
    current_due: date,
    billing_cycle: str,
    anchor_day: int | None = None,
) -> date | None:
    """Advance a bill due date by one cycle while preserving month-end / leap-year semantics."""
    if billing_cycle == "one_time":
        return None
    if billing_cycle == "weekly":
        return current_due + timedelta(days=7)
    if billing_cycle == "monthly":
        return add_months_clamped(current_due, 1, anchor_day=anchor_day)
    if billing_cycle == "quarterly":
        return add_months_clamped(current_due, 3, anchor_day=anchor_day)
    if billing_cycle == "yearly":
        return add_months_clamped(current_due, 12, anchor_day=anchor_day)
    raise ValueError(f"Unsupported billing_cycle: {billing_cycle}")


def advance_reminder_datetime(
    remind_at: datetime,
    recurrence_rule: str,
    timezone_name: str,
) -> datetime:
    """Advance a recurring reminder while preserving local wall-clock time in user's timezone."""
    tz = get_zone(timezone_name)
    aware = remind_at if remind_at.tzinfo is not None else remind_at.replace(tzinfo=UTC)
    local_dt = aware.astimezone(tz)
    local_date = local_dt.date()
    local_time = local_dt.timetz().replace(tzinfo=None)

    if recurrence_rule == "daily":
        next_date = local_date + timedelta(days=1)
    elif recurrence_rule == "weekly":
        next_date = local_date + timedelta(days=7)
    elif recurrence_rule == "monthly":
        next_date = add_months_clamped(local_date, 1)
    elif recurrence_rule == "yearly":
        next_date = add_months_clamped(local_date, 12)
    else:
        raise ValueError(f"Unsupported recurrence_rule: {recurrence_rule}")

    next_local = datetime.combine(next_date, local_time, tzinfo=tz)
    return next_local.astimezone(UTC)


def compute_bill_effective_status(
    effective_due_date: date | None,
    stored_status: str,
    today_local: date,
    lead_days: int = 3,
) -> str:
    """Compute effective bill status relative to the user's current local date."""
    if stored_status in {"paid", "paused", "cancelled"}:
        return stored_status
    if effective_due_date is None:
        return stored_status
    if effective_due_date < today_local:
        return "overdue"
    if effective_due_date <= today_local + timedelta(days=max(lead_days, 0)):
        return "due_soon"
    return "upcoming"


def _parse_hhmm(value: str) -> time:
    hour_str, minute_str = value.split(":")
    return time(int(hour_str), int(minute_str))


def is_within_quiet_hours(
    *,
    now_utc: datetime,
    timezone_name: str,
    quiet_enabled: bool,
    quiet_start: str | None,
    quiet_end: str | None,
) -> bool:
    """Check whether `now_utc` falls inside the user's configured local quiet hours."""
    if not quiet_enabled or not quiet_start or not quiet_end:
        return False
    tz = get_zone(timezone_name)
    local_t = now_utc.astimezone(tz).time().replace(tzinfo=None)
    start_t = _parse_hhmm(quiet_start)
    end_t = _parse_hhmm(quiet_end)

    if start_t == end_t:
        return False
    if start_t < end_t:
        return start_t <= local_t < end_t
    # Overnight window (e.g. 22:00 -> 07:00)
    return local_t >= start_t or local_t < end_t


def next_quiet_hours_end_utc(
    *,
    now_utc: datetime,
    timezone_name: str,
    quiet_start: str,
    quiet_end: str,
) -> datetime:
    """Compute the next UTC timestamp when the active quiet-hours window ends."""
    tz = get_zone(timezone_name)
    local_now = now_utc.astimezone(tz)
    end_t = _parse_hhmm(quiet_end)
    start_t = _parse_hhmm(quiet_start)
    local_t = local_now.time().replace(tzinfo=None)

    target_date = local_now.date()
    if start_t > end_t and local_t >= start_t or start_t < end_t and local_t >= end_t:
        target_date = target_date + timedelta(days=1)

    return datetime.combine(target_date, end_t, tzinfo=tz).astimezone(UTC)
