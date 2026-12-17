import { CheckCircle2, FileText, Receipt } from "lucide-react";

import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StateBlocks";
import { formatDateTimeInTz, formatMoney } from "@/lib/format";
import type { UserPreferences } from "@/types/auth";
import type { DashboardSummary } from "@/types/core";

interface RecentActivityProps {
  summary: DashboardSummary;
  prefs?: UserPreferences;
  locale: string;
}

export function RecentActivity({ summary, prefs, locale }: RecentActivityProps) {
  const { recent_payments, recent_bills, recent_tasks } = summary.recent_activity;
  const isEmpty =
    recent_payments.length === 0 &&
    recent_bills.length === 0 &&
    recent_tasks.length === 0;

  return (
    <Card padding="lg" className="flex flex-col">
      <CardHeader>
        <CardTitle>Recent activity</CardTitle>
      </CardHeader>

      {isEmpty ? (
        <p className="mt-4 text-sm text-[var(--color-text-muted)]">
          Create your first task, reminder, or bill to see recent activity.
        </p>
      ) : (
        <ul className="mt-4 space-y-3.5">
          {recent_payments.map((payment) => (
            <li key={`rp-${payment.id}`} className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-success-bg)] text-[var(--color-success-solid)]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[var(--color-text-primary)]">
                    Payment logged ({payment.payment_method || "Manual"})
                  </p>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    {formatDateTimeInTz(payment.paid_at, prefs)}
                  </p>
                </div>
              </div>
              <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--color-success-text)]">
                {formatMoney(payment.amount, payment.currency_code, locale)}
              </span>
            </li>
          ))}
          {recent_bills.slice(0, 3).map((bill) => (
            <li key={`rb-${bill.id}`} className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent-subtle)] text-[var(--color-accent-primary)]">
                  <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[var(--color-text-primary)]">
                    {bill.title}
                  </p>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    Bill added · {bill.category}
                  </p>
                </div>
              </div>
              <span className="shrink-0 text-xs font-medium tabular-nums text-[var(--color-text-secondary)]">
                {formatMoney(bill.amount, bill.currency_code, locale)}
              </span>
            </li>
          ))}
          {recent_tasks.slice(0, 3).map((task) => (
            <li key={`rt-${task.id}`} className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-bg-muted)] text-[var(--color-text-secondary)]">
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[var(--color-text-primary)]">
                    {task.title}
                  </p>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    Task added · {task.category}
                  </p>
                </div>
              </div>
              <StatusBadge status={task.status} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
