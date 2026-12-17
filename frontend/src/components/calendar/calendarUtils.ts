import type { UserPreferences } from "@/types/auth";
import type { CalendarFeedItemType, EventCategory } from "@/types/core";

export const ALL_FEED_TYPES: CalendarFeedItemType[] = [
  "event",
  "bill",
  "task",
  "reminder",
  "document",
];

export const ITEM_TYPE_META: Record<
  CalendarFeedItemType,
  { label: string; chipClass: string; badgeClass: string; dotClass: string }
> = {
  event: {
    label: "Events",
    chipClass:
      "border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)] text-[var(--color-accent-primary)]",
    badgeClass:
      "border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)] text-[var(--color-accent-primary)]",
    dotClass: "bg-[var(--color-accent-primary)]",
  },
  bill: {
    label: "Bills",
    chipClass:
      "border-[var(--color-success-border)] bg-[var(--color-success-bg)] text-[var(--color-success-text)]",
    badgeClass:
      "border-[var(--color-success-border)] bg-[var(--color-success-bg)] text-[var(--color-success-text)]",
    dotClass: "bg-[var(--color-success-solid)]",
  },
  task: {
    label: "Tasks",
    chipClass:
      "border-[var(--color-info-border)] bg-[var(--color-info-bg)] text-[var(--color-info-text)]",
    badgeClass:
      "border-[var(--color-info-border)] bg-[var(--color-info-bg)] text-[var(--color-info-text)]",
    dotClass: "bg-[var(--color-info-solid)]",
  },
  reminder: {
    label: "Reminders",
    chipClass:
      "border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] text-[var(--color-warning-text)]",
    badgeClass:
      "border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] text-[var(--color-warning-text)]",
    dotClass: "bg-[var(--color-warning-solid)]",
  },
  document: {
    label: "Documents",
    chipClass:
      "border-violet-200 bg-violet-50 text-violet-900",
    badgeClass:
      "border-violet-200 bg-violet-50 text-violet-900",
    dotClass: "bg-violet-600",
  },
};

export const EVENT_CATEGORY_OPTIONS: Array<{ value: EventCategory; label: string }> = [
  { value: "personal", label: "Personal" },
  { value: "work", label: "Work" },
  { value: "education", label: "Education" },
  { value: "family", label: "Family" },
  { value: "health", label: "Health" },
  { value: "travel", label: "Travel" },
  { value: "appointment", label: "Appointment" },
  { value: "renewal", label: "Renewal" },
  { value: "warranty_expiry", label: "Warranty Expiry" },
  { value: "other", label: "Other" },
];

export function formatDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseDateStr(yyyyMmDd: string): Date {
  const parts = yyyyMmDd.split("-").map(Number);
  const year = parts[0] ?? new Date().getFullYear();
  const month = (parts[1] ?? 1) - 1;
  const day = parts[2] ?? 1;
  return new Date(year, month, day);
}

export function getWeekDates(anchor: Date): Date[] {
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
  start.setDate(start.getDate() - start.getDay());
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    return d;
  });
}

export function formatTimeInTz(
  isoTimestamp: string,
  prefs?: Pick<UserPreferences, "timezone" | "locale">,
): string {
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(prefs?.locale ?? "en-IN", {
      timeZone: prefs?.timezone ?? "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  } catch {
    return "";
  }
}
