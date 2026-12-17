"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
} from "lucide-react";

import { CalendarItemModal } from "@/components/calendar/CalendarItemModal";
import {
  ALL_FEED_TYPES,
  formatDateStr,
  formatTimeInTz,
  getWeekDates,
  ITEM_TYPE_META,
  parseDateStr,
} from "@/components/calendar/calendarUtils";
import {
  EventModal,
  type EventFieldErrors,
  type EventFormState,
} from "@/components/calendar/EventModal";
import { useUserProfile } from "@/components/layout/UserProfileContext";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  StatusBadge,
} from "@/components/ui/StateBlocks";
import { calendarApi, eventsApi } from "@/lib/api-client";
import {
  formatDateTimeInTz,
  toLocalDateInputValue,
  toLocalTimeInputValue,
} from "@/lib/format";
import type {
  CalendarEvent,
  CalendarFeedItem,
  CalendarFeedItemType,
} from "@/types/core";

type CalendarViewMode = "month" | "week" | "day" | "agenda";

export default function CalendarPage() {
  const profile = useUserProfile();
  const prefs = profile?.preferences;
  const tz = prefs?.timezone ?? "Asia/Kolkata";
  const locale = prefs?.locale ?? "en-US";

  const todayDateStr = toLocalDateInputValue(new Date().toISOString(), tz);

  const [cursor, setCursor] = useState<Date>(() => new Date());
  const [viewMode, setViewMode] = useState<CalendarViewMode>("month");
  const [selectedTypes, setSelectedTypes] =
    useState<CalendarFeedItemType[]>(ALL_FEED_TYPES);

  const [items, setItems] = useState<CalendarFeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<CalendarFeedItem | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [form, setForm] = useState<EventFormState>({
    title: "",
    description: "",
    eventType: "personal",
    startDate: "",
    startTime: "09:00",
    endDate: "",
    endTime: "10:00",
    allDay: false,
    location: "",
    reminderMinutes: "60",
  });
  const [fieldErrors, setFieldErrors] = useState<EventFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const weekDates = useMemo(() => getWeekDates(cursor), [cursor]);

  const { rangeStartStr, rangeEndStr } = useMemo(() => {
    if (viewMode === "week") {
      return {
        rangeStartStr: formatDateStr(weekDates[0]!),
        rangeEndStr: formatDateStr(weekDates[6]!),
      };
    }
    if (viewMode === "day") {
      const dayStr = formatDateStr(cursor);
      return { rangeStartStr: dayStr, rangeEndStr: dayStr };
    }
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
    return {
      rangeStartStr: formatDateStr(first),
      rangeEndStr: formatDateStr(last),
    };
  }, [cursor, viewMode, weekDates]);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await calendarApi.feed({
        start: rangeStartStr,
        end: rangeEndStr,
        item_types:
          selectedTypes.length === ALL_FEED_TYPES.length
            ? undefined
            : selectedTypes,
      });
      setItems(res.items);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load calendar feed",
      );
    } finally {
      setLoading(false);
    }
  }, [rangeStartStr, rangeEndStr, selectedTypes]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  function toggleType(type: CalendarFeedItemType) {
    setSelectedTypes((prev) =>
      prev.includes(type)
        ? prev.length > 1
          ? prev.filter((item) => item !== type)
          : prev
        : [...prev, type],
    );
  }

  function stepPeriod(direction: -1 | 1) {
    if (viewMode === "week") {
      setCursor(
        (prev) =>
          new Date(
            prev.getFullYear(),
            prev.getMonth(),
            prev.getDate() + direction * 7,
          ),
      );
      return;
    }
    if (viewMode === "day") {
      setCursor(
        (prev) =>
          new Date(
            prev.getFullYear(),
            prev.getMonth(),
            prev.getDate() + direction,
          ),
      );
      return;
    }
    setCursor(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() + direction, 1),
    );
  }

  function goToday() {
    setCursor(todayDateStr ? parseDateStr(todayDateStr) : new Date());
  }

  function openCreateEvent(defaultDate?: string) {
    setEditingEvent(null);
    const targetDate = defaultDate || todayDateStr || formatDateStr(new Date());
    setForm({
      title: "",
      description: "",
      eventType: "personal",
      startDate: targetDate,
      startTime: "09:00",
      endDate: targetDate,
      endTime: "10:00",
      allDay: false,
      location: "",
      reminderMinutes: "60",
    });
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
  }

  async function openEditEvent(eventId: string) {
    setError(null);
    try {
      const ev = await eventsApi.get(eventId);
      setEditingEvent(ev);
      setForm({
        title: ev.title,
        description: ev.description ?? "",
        eventType: ev.event_type,
        startDate: toLocalDateInputValue(ev.starts_at, tz),
        startTime: toLocalTimeInputValue(ev.starts_at, tz),
        endDate: ev.ends_at ? toLocalDateInputValue(ev.ends_at, tz) : "",
        endTime: ev.ends_at ? toLocalTimeInputValue(ev.ends_at, tz) : "10:00",
        allDay: ev.all_day,
        location: ev.location ?? "",
        reminderMinutes:
          ev.reminder_minutes_before !== null
            ? String(ev.reminder_minutes_before)
            : "",
      });
      setFieldErrors({});
      setFormError(null);
      setSelectedItem(null);
      setModalOpen(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load event details",
      );
    }
  }

  function clearFieldError(field: keyof EventFieldErrors) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  async function handleSaveEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const nextErrors: EventFieldErrors = {};
    if (!form.title.trim()) {
      nextErrors.title = "Event title is required.";
    }
    if (!form.startDate) {
      nextErrors.startDate = "Start date is required.";
    }

    const trimmedReminder = form.reminderMinutes.trim();
    if (trimmedReminder !== "") {
      const mins = Number(trimmedReminder);
      if (!Number.isInteger(mins) || mins < 0 || mins > 10080) {
        nextErrors.reminderMinutes =
          "Reminder must be between 0 and 10,080 minutes.";
      }
    }

    const startsAtIso = form.allDay
      ? `${form.startDate}T00:00:00`
      : `${form.startDate}T${form.startTime || "09:00"}:00`;
    const endsAtIso = form.endDate
      ? form.allDay
        ? `${form.endDate}T23:59:59`
        : `${form.endDate}T${form.endTime || "10:00"}:00`
      : null;

    if (!nextErrors.startDate && endsAtIso && endsAtIso < startsAtIso) {
      nextErrors.endDate =
        "End date/time cannot be earlier than start date/time.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError(
        nextErrors.endDate ??
          nextErrors.reminderMinutes ??
          "Title and start date are required.",
      );
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim() || null,
        event_type: form.eventType,
        starts_at: startsAtIso,
        ends_at: endsAtIso,
        all_day: form.allDay,
        location: form.location.trim() || null,
        reminder_minutes_before:
          trimmedReminder !== "" ? Number(trimmedReminder) : null,
      };
      if (editingEvent) {
        await eventsApi.update(editingEvent.id, payload);
      } else {
        await eventsApi.create(payload);
      }
      setModalOpen(false);
      await loadFeed();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save event");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteEvent(eventId: string) {
    setDeleting(true);
    setError(null);
    try {
      await eventsApi.delete(eventId);
      setSelectedItem(null);
      await loadFeed();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete event");
    } finally {
      setDeleting(false);
    }
  }

  const periodLabel = useMemo(() => {
    try {
      if (viewMode === "week") {
        const startLabel = weekDates[0]!.toLocaleDateString(locale, {
          month: "short",
          day: "numeric",
        });
        const endLabel = weekDates[6]!.toLocaleDateString(locale, {
          month: "short",
          day: "numeric",
          year: "numeric",
        });
        return `${startLabel} – ${endLabel}`;
      }
      if (viewMode === "day") {
        return cursor.toLocaleDateString(locale, {
          weekday: "long",
          month: "short",
          day: "numeric",
          year: "numeric",
        });
      }
      return cursor.toLocaleDateString(locale, {
        month: "long",
        year: "numeric",
      });
    } catch {
      return cursor.toLocaleDateString("en-US", {
        month: "long",
        year: "numeric",
      });
    }
  }, [cursor, locale, viewMode, weekDates]);

  const calendarDays = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ day: number | null; dateStr: string | null }> = [];
    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push({ day: null, dateStr: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(
        d,
      ).padStart(2, "0")}`;
      cells.push({ day: d, dateStr });
    }
    return cells;
  }, [cursor]);

  const itemsByDate = useMemo(() => {
    const map: Record<string, CalendarFeedItem[]> = {};
    for (const item of items) {
      const dateKey = toLocalDateInputValue(item.starts_at, tz);
      if (!map[dateKey]) map[dateKey] = [];
      map[dateKey].push(item);
    }
    return map;
  }, [items, tz]);

  const todayItems = todayDateStr ? (itemsByDate[todayDateStr] ?? []) : [];
  const cursorDayStr = formatDateStr(cursor);
  const activeDayItems = itemsByDate[cursorDayStr] ?? [];
  const allDayItems = activeDayItems.filter((i) => i.all_day);
  const timedDayItems = activeDayItems.filter((i) => !i.all_day);

  const prevAriaLabel =
    viewMode === "week"
      ? "Previous week"
      : viewMode === "day"
        ? "Previous day"
        : "Previous month";
  const nextAriaLabel =
    viewMode === "week"
      ? "Next week"
      : viewMode === "day"
        ? "Next day"
        : "Next month";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text-primary)]">
            Calendar
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            Unified view of events, bills, tasks, reminders, and confirmed
            document expiries in {tz}.
          </p>
        </div>
        <Button
          type="button"
          variant="primary"
          onClick={() => openCreateEvent()}
          className="w-full sm:w-auto"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Event
        </Button>
      </header>

      <Card padding="sm">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => stepPeriod(-1)}
              aria-label={prevAriaLabel}
              className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] transition-colors hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-subtle)] hover:text-[var(--color-text-primary)]"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="min-w-40 text-center text-sm font-semibold text-[var(--color-text-primary)]">
              {periodLabel}
            </span>
            <button
              type="button"
              onClick={() => stepPeriod(1)}
              aria-label={nextAriaLabel}
              className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] transition-colors hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-subtle)] hover:text-[var(--color-text-primary)]"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={goToday}
              className="ml-1"
            >
              Today
            </Button>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between xl:justify-end">
            <div
              role="group"
              aria-label="Filter calendar item types"
              className="flex flex-wrap items-center gap-1.5"
            >
              {ALL_FEED_TYPES.map((type) => {
                const active = selectedTypes.includes(type);
                const meta = ITEM_TYPE_META[type];
                return (
                  <button
                    key={type}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleType(type)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium capitalize transition-colors duration-[var(--duration-fast)] ${
                      active
                        ? meta.chipClass
                        : "border-[var(--color-border-default)] bg-[var(--color-bg-surface)] text-[var(--color-text-subtle)] hover:text-[var(--color-text-secondary)]"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${
                        active ? meta.dotClass : "bg-[var(--color-text-subtle)]"
                      }`}
                    />
                    {type}
                  </button>
                );
              })}
            </div>

            <div
              role="tablist"
              aria-label="Calendar view mode"
              className="grid grid-cols-4 gap-1 rounded-[var(--radius-lg)] border border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] p-1 sm:inline-flex"
            >
              {(["month", "week", "day", "agenda"] as const).map((mode) => {
                const selected = viewMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setViewMode(mode)}
                    className={`rounded-[var(--radius-md)] px-2.5 py-1 text-xs font-medium capitalize transition-colors duration-[var(--duration-fast)] ${
                      selected
                        ? "bg-[var(--color-accent-primary)] text-[var(--color-text-on-accent)] shadow-[var(--shadow-xs)]"
                        : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface)] hover:text-[var(--color-text-primary)]"
                    }`}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {!loading && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-2.5 text-xs text-[var(--color-text-muted)]">
            <span>
              {items.length} {items.length === 1 ? "item" : "items"} in current{" "}
              {viewMode === "agenda" ? "month" : viewMode}
              {todayItems.length > 0
                ? ` · ${todayItems.length} scheduled today`
                : ""}
            </span>
            {todayItems.length > 0 && viewMode !== "day" && (
              <button
                type="button"
                onClick={() => {
                  goToday();
                  setViewMode("day");
                }}
                className="font-medium text-[var(--color-accent-primary)] hover:text-[var(--color-accent-hover)]"
              >
                View today&apos;s schedule →
              </button>
            )}
          </div>
        )}
      </Card>

      {error && <ErrorBanner message={error} onRetry={() => void loadFeed()} />}

      {loading ? (
        <LoadingState label="Loading calendar..." />
      ) : viewMode === "month" ? (
        <div className="overflow-x-auto rounded-[var(--radius-xl)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] shadow-[var(--shadow-xs)]">
          <div className="min-w-[42rem] md:min-w-0">
            <div className="grid grid-cols-7 border-b border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] text-center text-xs font-semibold text-[var(--color-text-secondary)]">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                <div key={d} className="py-2.5">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {calendarDays.map((cell, idx) => {
                const dayItems = cell.dateStr
                  ? (itemsByDate[cell.dateStr] ?? [])
                  : [];
                const isToday = Boolean(
                  cell.dateStr && cell.dateStr === todayDateStr,
                );
                return (
                  <div
                    key={cell.dateStr ?? `empty-${idx}`}
                    data-today={isToday ? "true" : undefined}
                    className={`min-h-28 border-r border-b border-[var(--color-border-subtle)] p-2 last:border-r-0 ${
                      isToday ? "bg-[var(--color-accent-subtle)]/30" : ""
                    }`}
                  >
                    {cell.day !== null && cell.dateStr && (
                      <>
                        <div className="flex items-center justify-between">
                          <span
                            className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-medium ${
                              isToday
                                ? "bg-[var(--color-accent-primary)] font-semibold text-[var(--color-text-on-accent)]"
                                : "text-[var(--color-text-secondary)]"
                            }`}
                          >
                            {cell.day}
                          </span>
                          <button
                            type="button"
                            onClick={() => openCreateEvent(cell.dateStr!)}
                            aria-label={`Add event on ${cell.dateStr}`}
                            className="rounded-[var(--radius-sm)] p-1 text-[var(--color-text-subtle)] transition-colors hover:bg-[var(--color-bg-muted)] hover:text-[var(--color-text-primary)]"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        <div className="mt-1.5 space-y-1">
                          {dayItems.slice(0, 3).map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setSelectedItem(item)}
                              className={`flex w-full items-center gap-1 truncate rounded-[var(--radius-sm)] border px-1.5 py-0.5 text-left text-[11px] font-medium transition-opacity hover:opacity-90 ${
                                ITEM_TYPE_META[item.item_type].chipClass
                              }`}
                            >
                              {!item.all_day && (
                                <span className="shrink-0 opacity-75">
                                  {formatTimeInTz(item.starts_at, prefs)}
                                </span>
                              )}
                              <span className="truncate">{item.title}</span>
                            </button>
                          ))}
                          {dayItems.length > 3 && (
                            <button
                              type="button"
                              onClick={() => {
                                setCursor(parseDateStr(cell.dateStr!));
                                setViewMode("day");
                              }}
                              className="text-[11px] font-medium text-[var(--color-accent-primary)] hover:underline"
                            >
                              +{dayItems.length - 3} more
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : viewMode === "week" ? (
        <div className="grid gap-3 md:grid-cols-7">
          {weekDates.map((dateObj) => {
            const dateStr = formatDateStr(dateObj);
            const dayItems = itemsByDate[dateStr] ?? [];
            const isToday = dateStr === todayDateStr;
            const dayHeading = dateObj.toLocaleDateString(locale, {
              weekday: "short",
              day: "numeric",
            });
            return (
              <Card
                key={dateStr}
                padding="sm"
                className={`flex flex-col gap-2.5 ${
                  isToday
                    ? "border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)]/25"
                    : ""
                }`}
              >
                <div className="flex items-center justify-between border-b border-[var(--color-border-subtle)] pb-2">
                  <span
                    className={`text-xs font-semibold ${
                      isToday
                        ? "text-[var(--color-accent-primary)]"
                        : "text-[var(--color-text-primary)]"
                    }`}
                  >
                    {dayHeading}
                    {isToday ? " · Today" : ""}
                  </span>
                  <button
                    type="button"
                    onClick={() => openCreateEvent(dateStr)}
                    aria-label={`Add event on ${dateStr}`}
                    className="rounded-[var(--radius-sm)] p-1 text-[var(--color-text-muted)] hover:bg-[var(--color-bg-muted)] hover:text-[var(--color-text-primary)]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                {dayItems.length === 0 ? (
                  <p className="text-xs text-[var(--color-text-subtle)]">
                    No items
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {dayItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedItem(item)}
                        className={`block w-full rounded-[var(--radius-md)] border px-2 py-1.5 text-left text-xs transition-opacity hover:opacity-90 ${
                          ITEM_TYPE_META[item.item_type].chipClass
                        }`}
                      >
                        <p className="truncate font-medium">{item.title}</p>
                        <p className="mt-0.5 text-[10px] opacity-80">
                          {item.all_day
                            ? "All day"
                            : formatTimeInTz(item.starts_at, prefs)}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      ) : viewMode === "day" ? (
        activeDayItems.length === 0 ? (
          <EmptyState
            title={`Nothing scheduled for ${periodLabel}`}
            description="Create an event for this day or switch to another date."
            action={
              <Button
                type="button"
                variant="primary"
                onClick={() => openCreateEvent(cursorDayStr)}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Event for This Day
              </Button>
            }
          />
        ) : (
          <div className="space-y-4">
            {allDayItems.length > 0 && (
              <Card padding="md">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
                  All-day ({allDayItems.length})
                </h2>
                <ul className="mt-3 space-y-2">
                  {allDayItems.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedItem(item)}
                        className="flex w-full flex-wrap items-center justify-between gap-2 rounded-[var(--radius-lg)] border border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--color-border-strong)]"
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
                              ITEM_TYPE_META[item.item_type].badgeClass
                            }`}
                          >
                            {item.item_type}
                          </span>
                          <span className="text-sm font-semibold text-[var(--color-text-primary)]">
                            {item.title}
                          </span>
                          <span className="rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] text-[var(--color-text-secondary)]">
                            All day
                          </span>
                        </div>
                        <StatusBadge status={item.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {timedDayItems.length > 0 && (
              <Card padding="md">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
                  Timed Schedule ({timedDayItems.length})
                </h2>
                <ul className="mt-3 divide-y divide-[var(--color-border-subtle)]">
                  {timedDayItems.map((item) => (
                    <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                      <button
                        type="button"
                        onClick={() => setSelectedItem(item)}
                        className="flex w-full flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] px-2 py-1.5 text-left transition-colors hover:bg-[var(--color-bg-subtle)]"
                      >
                        <div className="flex items-center gap-3">
                          <span className="inline-flex min-w-20 items-center gap-1 text-xs font-medium tabular-nums text-[var(--color-accent-primary)]">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            {formatTimeInTz(item.starts_at, prefs)}
                          </span>
                          <div>
                            <p className="text-sm font-semibold text-[var(--color-text-primary)]">
                              {item.title}
                            </p>
                            {item.description && (
                              <p className="text-xs text-[var(--color-text-muted)]">
                                {item.description}
                              </p>
                            )}
                          </div>
                        </div>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
                            ITEM_TYPE_META[item.item_type].badgeClass
                          }`}
                        >
                          {item.item_type}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        )
      ) : items.length === 0 ? (
        <EmptyState
          title="No items in this month"
          description="Create an event or adjust your type filters to see upcoming items."
          action={
            <Button
              type="button"
              variant="primary"
              onClick={() => openCreateEvent()}
            >
              Create Event
            </Button>
          }
        />
      ) : (
        <ul className="space-y-2.5">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-xl)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] p-4 shadow-[var(--shadow-xs)] transition-colors hover:border-[var(--color-border-strong)]"
            >
              <div className="flex min-w-0 items-start gap-3">
                <span
                  className={`mt-0.5 shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
                    ITEM_TYPE_META[item.item_type].badgeClass
                  }`}
                >
                  {item.item_type}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-[var(--color-text-primary)]">
                      {item.title}
                    </p>
                    {item.all_day && (
                      <span className="rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-text-secondary)]">
                        All day
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
                    {formatDateTimeInTz(item.starts_at, prefs, !item.all_day)}
                    {item.description ? ` · ${item.description}` : ""}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedItem(item)}
              >
                Details
              </Button>
            </li>
          ))}
        </ul>
      )}

      <CalendarItemModal
        item={selectedItem}
        prefs={prefs}
        deleting={deleting}
        onClose={() => {
          if (!deleting) setSelectedItem(null);
        }}
        onEditEvent={(id) => void openEditEvent(id)}
        onDeleteEvent={(id) => void handleDeleteEvent(id)}
      />

      <EventModal
        open={modalOpen}
        editingEvent={editingEvent}
        timezone={tz}
        form={form}
        fieldErrors={fieldErrors}
        formError={formError}
        saving={saving}
        onChange={setForm}
        onClearFieldError={clearFieldError}
        onClose={() => {
          if (!saving) setModalOpen(false);
        }}
        onSubmit={handleSaveEvent}
      />
    </div>
  );
}
