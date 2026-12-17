import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  PauseCircle,
  Pencil,
  Receipt,
  Repeat,
  Trash2,
} from "lucide-react";

import { StatusBadge } from "@/components/ui/StateBlocks";
import { formatDateOnly, formatDateTimeInTz, formatMoney } from "@/lib/format";
import type { UserPreferences } from "@/types/auth";
import type { Bill, BillPayment, BillingCycle } from "@/types/core";

const CYCLE_SHORT_LABELS: Record<BillingCycle, string> = {
  one_time: "one-time",
  weekly: "/ wk",
  monthly: "/ mo",
  quarterly: "/ qtr",
  yearly: "/ yr",
};

interface BillCardProps {
  bill: Bill;
  prefs?: Pick<UserPreferences, "timezone" | "locale" | "date_format">;
  locale: string;
  historyExpanded: boolean;
  historyLoading: boolean;
  payments: BillPayment[];
  busy?: boolean;
  onPay: (bill: Bill) => void;
  onToggleHistory: (billId: string) => void;
  onEdit: (bill: Bill) => void;
  onDelete: (billId: string) => void;
}

function BillStatusIcon({ status }: { status: Bill["effective_status"] }) {
  if (status === "overdue") {
    return (
      <span
        aria-hidden="true"
        className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--color-error-border)] bg-[var(--color-error-bg)] text-[var(--color-error-solid)]"
      >
        <AlertTriangle className="h-4 w-4" />
      </span>
    );
  }
  if (status === "due_soon") {
    return (
      <span
        aria-hidden="true"
        className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] text-[var(--color-warning-solid)]"
      >
        <Clock className="h-4 w-4" />
      </span>
    );
  }
  if (status === "paid") {
    return (
      <span
        aria-hidden="true"
        className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--color-success-border)] bg-[var(--color-success-bg)] text-[var(--color-success-solid)]"
      >
        <CheckCircle2 className="h-4 w-4" />
      </span>
    );
  }
  if (status === "paused" || status === "cancelled") {
    return (
      <span
        aria-hidden="true"
        className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--color-border-default)] bg-[var(--color-bg-muted)] text-[var(--color-text-muted)]"
      >
        <PauseCircle className="h-4 w-4" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)] text-[var(--color-accent-primary)]"
    >
      <Receipt className="h-4 w-4" />
    </span>
  );
}

export function BillCard({
  bill,
  prefs,
  locale,
  historyExpanded,
  historyLoading,
  payments,
  busy = false,
  onPay,
  onToggleHistory,
  onEdit,
  onDelete,
}: BillCardProps) {
  const canPay =
    bill.status !== "cancelled" &&
    !(bill.billing_cycle === "one_time" && bill.status === "paid");

  const status = bill.effective_status;
  const dueDateDisplay = bill.effective_due_date
    ? formatDateOnly(bill.effective_due_date, prefs)
    : formatDateOnly(bill.due_date, prefs);

  const cardSurfaceClass =
    status === "overdue"
      ? "border-[var(--color-error-border)] bg-[var(--color-error-bg)]/30 hover:border-[var(--color-error-solid)]/40"
      : status === "due_soon"
        ? "border-[var(--color-warning-border)] bg-[var(--color-warning-bg)]/25 hover:border-[var(--color-warning-solid)]/40"
        : "border-[var(--color-border-default)] bg-[var(--color-bg-surface)] hover:border-[var(--color-border-strong)]";

  const dueDateLabel =
    status === "overdue"
      ? `Overdue · Due ${dueDateDisplay}`
      : status === "due_soon"
        ? `Due soon · ${dueDateDisplay}`
        : status === "paid"
          ? `Paid · Due ${dueDateDisplay}`
          : bill.billing_cycle === "one_time"
            ? `Due ${dueDateDisplay}`
            : `Next due ${dueDateDisplay}`;

  const dueDateColor =
    status === "overdue"
      ? "font-medium text-[var(--color-error-text)]"
      : status === "due_soon"
        ? "font-medium text-[var(--color-warning-text)]"
        : status === "paid"
          ? "text-[var(--color-success-text)]"
          : "text-[var(--color-text-secondary)]";

  return (
    <li
      className={`rounded-[var(--radius-xl)] border p-4 shadow-[var(--shadow-xs)] transition-colors duration-[var(--duration-fast)] sm:p-5 ${cardSurfaceClass}`}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3.5">
          <BillStatusIcon status={status} />

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-[var(--color-text-primary)]">
                {bill.title}
              </h2>
              <StatusBadge status={status} />
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] px-2.5 py-0.5 text-xs font-medium capitalize text-[var(--color-text-secondary)]">
                {bill.billing_cycle !== "one_time" && (
                  <Repeat className="h-3 w-3 text-[var(--color-accent-primary)]" aria-hidden="true" />
                )}
                {bill.billing_cycle.replace("_", " ")}
              </span>
              {bill.auto_pay && (
                <span className="inline-flex items-center rounded-full border border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-accent-primary)]">
                  Auto-pay
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
              <span className={dueDateColor}>{dueDateLabel}</span>
              <span className="text-[var(--color-text-subtle)]" aria-hidden="true">
                ·
              </span>
              <span className="rounded-md bg-[var(--color-bg-muted)] px-2 py-0.5 capitalize text-[var(--color-text-secondary)]">
                {bill.category}
              </span>
              {bill.vendor_name && (
                <>
                  <span className="text-[var(--color-text-subtle)]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[var(--color-text-muted)]">
                    {bill.vendor_name}
                  </span>
                </>
              )}
            </div>

            {bill.notes && (
              <p className="text-xs leading-relaxed text-[var(--color-text-muted)]">
                {bill.notes}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-[var(--color-border-subtle)] pt-3 lg:shrink-0 lg:items-end lg:border-t-0 lg:pt-0">
          <div className="flex items-baseline justify-between gap-2 lg:justify-end">
            <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-text-muted)] lg:hidden">
              Amount
            </span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-lg font-semibold tracking-tight tabular-nums text-[var(--color-text-primary)]">
                {formatMoney(bill.amount, bill.currency_code, locale)}
              </span>
              <span className="text-xs text-[var(--color-text-muted)]">
                {CYCLE_SHORT_LABELS[bill.billing_cycle]}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {canPay && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onPay(bill)}
                className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--color-success-solid)] px-3 text-xs font-medium text-[var(--color-text-on-accent)] shadow-[var(--shadow-xs)] transition-colors duration-[var(--duration-fast)] hover:bg-teal-700 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Mark as Paid
              </button>
            )}

            <button
              type="button"
              aria-expanded={historyExpanded}
              onClick={() => onToggleHistory(bill.id)}
              className="inline-flex h-8 items-center gap-1 rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-2.5 text-xs font-medium text-[var(--color-text-secondary)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-subtle)] hover:text-[var(--color-text-primary)]"
            >
              History
              {historyExpanded ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => onEdit(bill)}
              aria-label={`Edit ${bill.title}`}
              title="Edit bill"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--color-bg-muted)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => onDelete(bill.id)}
              aria-label={`Delete ${bill.title}`}
              title="Delete bill"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--color-error-bg)] hover:text-[var(--color-error-solid)] disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {historyExpanded && (
        <div className="mt-4 border-t border-[var(--color-border-subtle)] pt-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
              Payment History
            </h3>
            {!historyLoading && payments.length > 0 && (
              <span className="text-xs text-[var(--color-text-muted)]">
                {payments.length}{" "}
                {payments.length === 1 ? "payment" : "payments"}
              </span>
            )}
          </div>

          {historyLoading ? (
            <p className="mt-2.5 text-xs text-[var(--color-text-muted)]">
              Loading payment history...
            </p>
          ) : payments.length === 0 ? (
            <p className="mt-2.5 text-xs text-[var(--color-text-muted)]">
              No payments recorded for this bill yet.
            </p>
          ) : (
            <ul className="mt-2.5 divide-y divide-[var(--color-border-subtle)] rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)]/60 px-3">
              {payments.map((payment) => (
                <li
                  key={payment.id}
                  className="flex flex-col gap-1.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2 text-[var(--color-text-secondary)]">
                    <CreditCard
                      className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-muted)]"
                      aria-hidden="true"
                    />
                    <span className="font-medium text-[var(--color-text-primary)]">
                      {formatDateTimeInTz(payment.paid_at, prefs)}
                    </span>
                    {payment.payment_method && (
                      <span className="rounded-[var(--radius-sm)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-text-secondary)]">
                        {payment.payment_method}
                      </span>
                    )}
                    {payment.reference_note && (
                      <span className="text-[var(--color-text-muted)]">
                        · {payment.reference_note}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2.5 sm:justify-end">
                    <StatusBadge status="paid" />
                    <span className="font-semibold tabular-nums text-[var(--color-text-primary)]">
                      {formatMoney(payment.amount, payment.currency_code, locale)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}
