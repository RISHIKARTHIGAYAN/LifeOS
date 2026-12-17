import Link from "next/link";
import { ArrowRight, CalendarClock } from "lucide-react";

import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { PriorityBadge, StatusBadge } from "@/components/ui/StateBlocks";
import { formatDateTimeInTz } from "@/lib/format";
import type { UserPreferences } from "@/types/auth";
import type { DashboardSummary } from "@/types/core";

interface UpcomingScheduleProps {
  summary: DashboardSummary;
  prefs?: UserPreferences;
}

export function UpcomingSchedule({ summary, prefs }: UpcomingScheduleProps) {
  const { upcoming_reminders, upcoming_tasks } = summary.upcoming_responsibilities;
  const isEmpty = upcoming_reminders.length === 0 && upcoming_tasks.length === 0;

  return (
    <Card padding="lg" className="flex flex-col">
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Upcoming schedule</CardTitle>
        <Link
          href="/reminders"
          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-accent-primary)] transition-colors hover:text-[var(--color-accent-hover)]"
        >
          Reminders <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </CardHeader>

      {isEmpty ? (
        <p className="mt-4 text-sm text-[var(--color-text-muted)]">
          No upcoming reminders or tasks in the next {summary.due_soon.days_ahead} days.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-[var(--color-border-subtle)]">
          {upcoming_reminders.map((rem) => (
            <li key={`ur-${rem.id}`} className="py-2.5">
              <Link
                href="/reminders"
                className="-mx-2 flex items-center justify-between gap-3 rounded-[var(--radius-md)] px-2 py-1 transition-colors hover:bg-[var(--color-bg-subtle)]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <CalendarClock
                    className="h-4 w-4 shrink-0 text-[var(--color-accent-primary)]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--color-text-primary)]">
                      {rem.title}
                    </p>
                    <p className="text-xs text-[var(--color-text-muted)]">
                      Reminder · {formatDateTimeInTz(rem.effective_at, prefs)}
                    </p>
                  </div>
                </div>
                <StatusBadge status={rem.status} />
              </Link>
            </li>
          ))}
          {upcoming_tasks.map((task) => (
            <li key={`ut-${task.id}`} className="py-2.5">
              <Link
                href="/tasks"
                className="-mx-2 flex items-center justify-between gap-3 rounded-[var(--radius-md)] px-2 py-1 transition-colors hover:bg-[var(--color-bg-subtle)]"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[var(--color-text-primary)]">
                    {task.title}
                  </p>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    Task · {formatDateTimeInTz(task.due_at, prefs, task.has_due_time)}
                  </p>
                </div>
                <PriorityBadge priority={task.priority} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
