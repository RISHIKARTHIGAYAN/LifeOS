import { AlertTriangle, CalendarClock, Clock } from "lucide-react";

import { formatCurrencyTotals } from "@/lib/format";
import type { Bill, BillsSummary } from "@/types/core";

interface BillSummaryCardsProps {
  summary: BillsSummary;
  bills: Bill[];
  defaultCurrency: string;
  locale: string;
}

export function sumBillsByCurrency(items: Bill[]): Record<string, string> {
  const totals: Record<string, number> = {};
  for (const item of items) {
    const num = Number(item.amount);
    if (!Number.isNaN(num)) {
      totals[item.currency_code] = (totals[item.currency_code] ?? 0) + num;
    }
  }
  const formatted: Record<string, string> = {};
  for (const [currency, total] of Object.entries(totals)) {
    formatted[currency] = total.toFixed(2);
  }
  return formatted;
}

export function BillSummaryCards({
  summary,
  bills,
  defaultCurrency,
  locale,
}: BillSummaryCardsProps) {
  const dueSoonBills = bills.filter((b) => b.effective_status === "due_soon");
  const dueSoonTotals = sumBillsByCurrency(dueSoonBills);
  const hasOverdue = summary.overdue_count > 0;
  const hasDueSoon = dueSoonBills.length > 0;

  return (
    <section
      aria-label="Bills financial summary"
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      <div className="flex flex-col justify-between rounded-[var(--radius-xl)] border border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)]/45 p-5 shadow-[var(--shadow-xs)]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-accent-primary)]">
            Upcoming (Next 30 Days)
          </span>
          <CalendarClock
            className="h-4 w-4 text-[var(--color-accent-primary)]"
            aria-hidden="true"
          />
        </div>
        <div className="mt-4">
          <p className="text-2xl font-semibold tracking-tight tabular-nums text-[var(--color-text-primary)] sm:text-[1.75rem]">
            {formatCurrencyTotals(
              summary.upcoming_totals_by_currency,
              defaultCurrency,
              locale,
            )}
          </p>
          <p className="mt-1.5 text-xs text-[var(--color-text-secondary)]">
            {summary.upcoming_count} upcoming{" "}
            {summary.upcoming_count === 1 ? "bill" : "bills"}
          </p>
        </div>
      </div>

      <div
        className={`flex flex-col justify-between rounded-[var(--radius-xl)] border p-5 shadow-[var(--shadow-xs)] ${
          hasDueSoon
            ? "border-[var(--color-warning-border)] bg-[var(--color-warning-bg)]/45"
            : "border-[var(--color-border-default)] bg-[var(--color-bg-surface)]"
        }`}
      >
        <div className="flex items-center justify-between">
          <span
            className={`text-xs font-semibold uppercase tracking-wider ${
              hasDueSoon
                ? "text-[var(--color-warning-text)]"
                : "text-[var(--color-text-muted)]"
            }`}
          >
            Due Soon
          </span>
          <Clock
            className={`h-4 w-4 ${
              hasDueSoon
                ? "text-[var(--color-warning-solid)]"
                : "text-[var(--color-text-subtle)]"
            }`}
            aria-hidden="true"
          />
        </div>
        <div className="mt-4">
          <p className="text-2xl font-semibold tracking-tight tabular-nums text-[var(--color-text-primary)] sm:text-[1.75rem]">
            {formatCurrencyTotals(dueSoonTotals, defaultCurrency, locale)}
          </p>
          <p className="mt-1.5 text-xs text-[var(--color-text-secondary)]">
            {dueSoonBills.length}{" "}
            {dueSoonBills.length === 1 ? "bill" : "bills"} due soon
          </p>
        </div>
      </div>

      <div
        className={`flex flex-col justify-between rounded-[var(--radius-xl)] border p-5 shadow-[var(--shadow-xs)] sm:col-span-2 lg:col-span-1 ${
          hasOverdue
            ? "border-[var(--color-error-border)] bg-[var(--color-error-bg)]/50"
            : "border-[var(--color-border-default)] bg-[var(--color-bg-surface)]"
        }`}
      >
        <div className="flex items-center justify-between">
          <span
            className={`text-xs font-semibold uppercase tracking-wider ${
              hasOverdue
                ? "text-[var(--color-error-text)]"
                : "text-[var(--color-text-muted)]"
            }`}
          >
            Overdue
          </span>
          <AlertTriangle
            className={`h-4 w-4 ${
              hasOverdue
                ? "text-[var(--color-error-solid)]"
                : "text-[var(--color-text-subtle)]"
            }`}
            aria-hidden="true"
          />
        </div>
        <div className="mt-4">
          <p
            className={`text-2xl font-semibold tracking-tight tabular-nums sm:text-[1.75rem] ${
              hasOverdue
                ? "text-[var(--color-error-text)]"
                : "text-[var(--color-text-primary)]"
            }`}
          >
            {formatCurrencyTotals(
              summary.overdue_totals_by_currency,
              defaultCurrency,
              locale,
            )}
          </p>
          <p className="mt-1.5 text-xs text-[var(--color-text-secondary)]">
            {summary.overdue_count} overdue{" "}
            {summary.overdue_count === 1 ? "bill" : "bills"}
          </p>
        </div>
      </div>
    </section>
  );
}
