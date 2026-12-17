import Link from "next/link";
import { AlarmClock, AlertTriangle, ArrowUpRight, CheckCircle2, Receipt } from "lucide-react";

import { formatCurrencyTotals } from "@/lib/format";
import type { DashboardSummary } from "@/types/core";

interface DashboardSummaryCardsProps {
  summary: DashboardSummary;
  locale: string;
  overdueCount: number;
  dueTodayCount: number;
}

export function DashboardSummaryCards({
  summary,
  locale,
  overdueCount,
  dueTodayCount,
}: DashboardSummaryCardsProps) {
  const hasOverdue = overdueCount > 0;

  return (
    <section aria-label="Daily summary metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Link
        href="/tasks"
        className={`group flex flex-col justify-between rounded-[var(--radius-xl)] border p-5 shadow-[var(--shadow-xs)] transition-all duration-[var(--duration-fast)] hover:-translate-y-0.5 hover:shadow-[var(--shadow-sm)] motion-reduce:transform-none ${
          hasOverdue
            ? "border-[var(--color-error-border)] bg-[var(--color-error-bg)]/50"
            : "border-[var(--color-border-default)] bg-[var(--color-bg-surface)]"
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
            Needs Attention
          </span>
          <AlertTriangle
            className={`h-4 w-4 ${
              hasOverdue ? "text-[var(--color-error-solid)]" : "text-[var(--color-text-subtle)]"
            }`}
            aria-hidden="true"
          />
        </div>
        <div className="mt-4">
          <p className="text-3xl font-semibold tracking-tight tabular-nums text-[var(--color-text-primary)]">
            {overdueCount}
          </p>
          <p className="mt-1.5 text-xs text-[var(--color-text-secondary)]">
            {summary.attention_today.overdue_bills.length} bills ·{" "}
            {summary.attention_today.overdue_tasks.length} tasks ·{" "}
            {summary.attention_today.overdue_reminders.length} reminders
          </p>
        </div>
      </Link>

      <Link
        href="/tasks"
        className="group flex flex-col justify-between rounded-[var(--radius-xl)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] p-5 shadow-[var(--shadow-xs)] transition-all duration-[var(--duration-fast)] hover:-translate-y-0.5 hover:border-[var(--color-border-strong)] hover:shadow-[var(--shadow-sm)] motion-reduce:transform-none"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
            Due Today
          </span>
          <CheckCircle2 className="h-4 w-4 text-[var(--color-info-solid)]" aria-hidden="true" />
        </div>
        <div className="mt-4">
          <p className="text-3xl font-semibold tracking-tight tabular-nums text-[var(--color-text-primary)]">
            {dueTodayCount}
          </p>
          <p className="mt-1.5 text-xs text-[var(--color-text-secondary)]">
            {summary.attention_today.due_today_tasks.length} tasks ·{" "}
            {summary.attention_today.due_today_bills.length} bills
          </p>
        </div>
      </Link>

      <Link
        href="/bills"
        className="group flex flex-col justify-between rounded-[var(--radius-xl)] border border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)]/45 p-5 shadow-[var(--shadow-xs)] transition-all duration-[var(--duration-fast)] hover:-translate-y-0.5 hover:shadow-[var(--shadow-sm)] motion-reduce:transform-none"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-accent-primary)]">
            Upcoming Payments
          </span>
          <Receipt className="h-4 w-4 text-[var(--color-accent-primary)]" aria-hidden="true" />
        </div>
        <div className="mt-4">
          <p className="text-2xl font-semibold tracking-tight tabular-nums text-[var(--color-text-primary)] sm:text-[1.75rem]">
            {formatCurrencyTotals(
              summary.due_soon.totals_by_currency,
              summary.currency_code,
              locale,
            )}
          </p>
          <div className="mt-1.5 flex items-center justify-between text-xs text-[var(--color-text-secondary)]">
            <span>
              {summary.due_soon.bills.length} bills in {summary.due_soon.days_ahead}d
            </span>
            <ArrowUpRight
              className="h-3.5 w-3.5 text-[var(--color-accent-primary)] opacity-70 transition-opacity group-hover:opacity-100"
              aria-hidden="true"
            />
          </div>
        </div>
      </Link>

      <Link
        href="/reminders"
        className="group flex flex-col justify-between rounded-[var(--radius-xl)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] p-5 shadow-[var(--shadow-xs)] transition-all duration-[var(--duration-fast)] hover:-translate-y-0.5 hover:border-[var(--color-border-strong)] hover:shadow-[var(--shadow-sm)] motion-reduce:transform-none"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
            Upcoming Reminders
          </span>
          <AlarmClock className="h-4 w-4 text-[var(--color-accent-primary)]" aria-hidden="true" />
        </div>
        <div className="mt-4">
          <p className="text-3xl font-semibold tracking-tight tabular-nums text-[var(--color-text-primary)]">
            {summary.upcoming_responsibilities.upcoming_reminders.length}
          </p>
          <p className="mt-1.5 text-xs text-[var(--color-text-secondary)]">
            {summary.upcoming_responsibilities.upcoming_tasks.length} upcoming tasks
          </p>
        </div>
      </Link>
    </section>
  );
}
