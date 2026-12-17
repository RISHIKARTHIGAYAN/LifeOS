import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";

import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { PriorityBadge, StatusBadge } from "@/components/ui/StateBlocks";
import { formatDateOnly, formatDateTimeInTz, formatMoney } from "@/lib/format";
import type { UserPreferences } from "@/types/auth";
import type { DashboardSummary } from "@/types/core";

interface AttentionCentreProps {
  summary: DashboardSummary;
  prefs?: UserPreferences;
  locale: string;
  overdueCount: number;
  dueTodayCount: number;
}

export function AttentionCentre({
  summary,
  prefs,
  locale,
  overdueCount,
  dueTodayCount,
}: AttentionCentreProps) {
  const isEmpty = overdueCount === 0 && dueTodayCount === 0;

  return (
    <Card padding="lg" className="flex flex-col">
      <CardHeader className="flex-row items-center justify-between">
        <div className="flex items-center gap-2">
          <CardTitle>What needs your attention?</CardTitle>
          {overdueCount > 0 && (
            <span className="rounded-full bg-[var(--color-error-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-error-text)]">
              {overdueCount} overdue
            </span>
          )}
        </div>
        <Link
          href="/tasks"
          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-accent-primary)] transition-colors hover:text-[var(--color-accent-hover)]"
        >
          View all <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </CardHeader>

      {isEmpty ? (
        <div className="mt-5 flex flex-col items-center justify-center rounded-[var(--radius-lg)] border border-dashed border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] px-4 py-8 text-center">
          <CheckCircle2
            className="h-6 w-6 text-[var(--color-success-solid)]"
            aria-hidden="true"
          />
          <p className="mt-2 text-sm font-medium text-[var(--color-text-primary)]">
            Nothing overdue or due today
          </p>
          <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
            Your bills, tasks, and reminders are all on track.
          </p>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-[var(--color-border-subtle)]">
          {summary.attention_today.overdue_bills.map((bill) => (
            <li key={`ob-${bill.id}`} className="py-2.5">
              <Link
                href="/bills"
                className="-mx-2 flex items-center justify-between gap-3 rounded-[var(--radius-md)] px-2 py-1.5 transition-colors hover:bg-[var(--color-bg-subtle)]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--color-error-solid)]" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--color-text-primary)]">
                      {bill.title}
                    </p>
                    <p className="text-xs text-[var(--color-error-text)]">
                      Bill overdue · Due {formatDateOnly(bill.effective_due_date, prefs)}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--color-text-primary)]">
                  {formatMoney(bill.amount, bill.currency_code, locale)}
                </span>
              </Link>
            </li>
          ))}
          {summary.attention_today.due_today_bills.map((bill) => (
            <li key={`tb-${bill.id}`} className="py-2.5">
              <Link
                href="/bills"
                className="-mx-2 flex items-center justify-between gap-3 rounded-[var(--radius-md)] px-2 py-1.5 transition-colors hover:bg-[var(--color-bg-subtle)]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--color-warning-solid)]" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--color-text-primary)]">
                      {bill.title}
                    </p>
                    <p className="text-xs text-[var(--color-warning-text)]">Bill due today</p>
                  </div>
                </div>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--color-text-primary)]">
                  {formatMoney(bill.amount, bill.currency_code, locale)}
                </span>
              </Link>
            </li>
          ))}
          {summary.attention_today.overdue_tasks.map((task) => (
            <li key={`ot-${task.id}`} className="py-2.5">
              <Link
                href="/tasks"
                className="-mx-2 flex items-center justify-between gap-3 rounded-[var(--radius-md)] px-2 py-1.5 transition-colors hover:bg-[var(--color-bg-subtle)]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--color-error-solid)]" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--color-text-primary)]">
                      {task.title}
                    </p>
                    <p className="text-xs text-[var(--color-error-text)]">
                      Overdue task · {formatDateTimeInTz(task.due_at, prefs, task.has_due_time)}
                    </p>
                  </div>
                </div>
                <PriorityBadge priority={task.priority} />
              </Link>
            </li>
          ))}
          {summary.attention_today.due_today_tasks.map((task) => (
            <li key={`tt-${task.id}`} className="py-2.5">
              <Link
                href="/tasks"
                className="-mx-2 flex items-center justify-between gap-3 rounded-[var(--radius-md)] px-2 py-1.5 transition-colors hover:bg-[var(--color-bg-subtle)]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--color-info-solid)]" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--color-text-primary)]">
                      {task.title}
                    </p>
                    <p className="text-xs text-[var(--color-text-muted)]">Task due today</p>
                  </div>
                </div>
                <PriorityBadge priority={task.priority} />
              </Link>
            </li>
          ))}
          {summary.attention_today.overdue_reminders.map((rem) => (
            <li key={`or-${rem.id}`} className="py-2.5">
              <Link
                href="/reminders"
                className="-mx-2 flex items-center justify-between gap-3 rounded-[var(--radius-md)] px-2 py-1.5 transition-colors hover:bg-[var(--color-bg-subtle)]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--color-error-solid)]" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--color-text-primary)]">
                      {rem.title}
                    </p>
                    <p className="text-xs text-[var(--color-error-text)]">
                      Reminder past due · {formatDateTimeInTz(rem.effective_at, prefs)}
                    </p>
                  </div>
                </div>
                <StatusBadge status={rem.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
