import Link from "next/link";
import { AlarmClock, CheckSquare, Globe, Receipt, Upload } from "lucide-react";

interface DashboardHeaderProps {
  fullName?: string | null;
  timezone: string;
  currencyCode: string;
  locale: string;
  overdueCount: number;
  dueTodayCount: number;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatCurrentDate(locale: string, timezone: string): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      weekday: "long",
      month: "long",
      day: "numeric",
      timeZone: timezone,
    }).format(new Date());
  } catch {
    return new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
    }).format(new Date());
  }
}

export function DashboardHeader({
  fullName,
  timezone,
  currencyCode,
  locale,
  overdueCount,
  dueTodayCount,
}: DashboardHeaderProps) {
  const greeting = getGreeting();
  const displayName = fullName?.trim() ? `, ${fullName.trim().split(" ")[0]}` : "";
  const todayLabel = formatCurrentDate(locale, timezone);

  const overviewText =
    overdueCount === 0 && dueTodayCount === 0
      ? "Everything is on track. No overdue items or deadlines today."
      : `You have ${overdueCount} overdue and ${dueTodayCount} due today.`;

  return (
    <header className="overflow-hidden rounded-[var(--radius-xl)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] shadow-[var(--shadow-sm)]">
      <div className="h-1 w-full bg-[var(--color-accent-primary)]" aria-hidden="true" />
      <div className="flex flex-col gap-6 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-accent-primary)]">
              {todayLabel}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--color-text-secondary)]">
              <Globe className="h-3 w-3 text-[var(--color-text-muted)]" aria-hidden="true" />
              {timezone} · {currencyCode}
            </span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text-primary)] sm:text-3xl">
            {greeting}
            {displayName}
          </h1>
          <p className="text-sm text-[var(--color-text-secondary)]">{overviewText}</p>
        </div>

        <nav
          aria-label="Quick actions"
          className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center"
        >
          <Link
            href="/tasks"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] px-3.5 text-xs font-medium text-[var(--color-text-primary)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-muted)]"
          >
            <CheckSquare className="h-4 w-4 text-[var(--color-accent-primary)]" aria-hidden="true" />
            Add Task
          </Link>
          <Link
            href="/reminders"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] px-3.5 text-xs font-medium text-[var(--color-text-primary)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-muted)]"
          >
            <AlarmClock className="h-4 w-4 text-[var(--color-accent-primary)]" aria-hidden="true" />
            Add Reminder
          </Link>
          <Link
            href="/bills"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] px-3.5 text-xs font-medium text-[var(--color-text-primary)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-muted)]"
          >
            <Receipt className="h-4 w-4 text-[var(--color-accent-primary)]" aria-hidden="true" />
            Add Bill
          </Link>
          <Link
            href="/vault"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-[var(--radius-lg)] bg-[var(--color-accent-primary)] px-4 text-xs font-medium text-[var(--color-text-on-accent)] shadow-[var(--shadow-xs)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--color-accent-hover)] active:bg-[var(--color-accent-active)]"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Upload Document
          </Link>
        </nav>
      </div>
    </header>
  );
}
