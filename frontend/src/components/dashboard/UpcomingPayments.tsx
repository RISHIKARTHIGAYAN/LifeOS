import Link from "next/link";
import { ArrowRight, Receipt } from "lucide-react";

import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StateBlocks";
import { formatCurrencyTotals, formatDateOnly, formatMoney } from "@/lib/format";
import type { UserPreferences } from "@/types/auth";
import type { DashboardSummary } from "@/types/core";

interface UpcomingPaymentsProps {
  summary: DashboardSummary;
  prefs?: UserPreferences;
  locale: string;
}

export function UpcomingPayments({ summary, prefs, locale }: UpcomingPaymentsProps) {
  const totalFormatted = formatCurrencyTotals(
    summary.due_soon.totals_by_currency,
    summary.currency_code,
    locale,
  );

  return (
    <Card padding="lg" className="flex flex-col">
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Upcoming payments</CardTitle>
        <Link
          href="/bills"
          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-accent-primary)] transition-colors hover:text-[var(--color-accent-hover)]"
        >
          View bills <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </CardHeader>

      <div className="mt-4 flex items-center justify-between rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] px-4 py-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
            Next {summary.due_soon.days_ahead} days total
          </p>
          <p className="mt-0.5 text-xl font-semibold tracking-tight tabular-nums text-[var(--color-text-primary)]">
            {totalFormatted}
          </p>
        </div>
        <span className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-bg-surface)] text-[var(--color-accent-primary)] shadow-[var(--shadow-xs)]">
          <Receipt className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>

      {summary.due_soon.bills.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--color-text-muted)]">
          No bills due in the next {summary.due_soon.days_ahead} days.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-[var(--color-border-subtle)]">
          {summary.due_soon.bills.map((bill) => (
            <li key={bill.id} className="py-2.5">
              <Link
                href="/bills"
                className="-mx-2 flex items-center justify-between gap-3 rounded-[var(--radius-md)] px-2 py-1.5 transition-colors hover:bg-[var(--color-bg-subtle)]"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[var(--color-text-primary)]">
                    {bill.title}
                  </p>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    Due {formatDateOnly(bill.effective_due_date, prefs)} ·{" "}
                    {bill.billing_cycle.replace("_", " ")}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-semibold tabular-nums text-[var(--color-text-primary)]">
                    {formatMoney(bill.amount, bill.currency_code, locale)}
                  </p>
                  <StatusBadge status={bill.effective_status} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
