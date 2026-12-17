import Link from "next/link";
import type { ReactNode } from "react";
import { AlertCircle, Loader2 } from "lucide-react";

export function LoadingState({ label = "Loading..." }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-center rounded-[var(--radius-xl)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] py-14 text-sm text-[var(--color-text-muted)] shadow-[var(--shadow-xs)]"
    >
      <Loader2
        className="mr-2.5 h-4 w-4 animate-spin text-[var(--color-accent-primary)]"
        aria-hidden="true"
      />
      <span>{label}</span>
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-xl)] border border-[var(--color-error-border)] bg-[var(--color-error-bg)] px-5 py-4 text-sm text-[var(--color-error-text)]"
    >
      <div className="flex items-center gap-2.5">
        <AlertCircle
          className="h-4 w-4 shrink-0 text-[var(--color-error-solid)]"
          aria-hidden="true"
        />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-[var(--radius-md)] bg-[var(--color-error-solid)] px-3 py-1.5 text-xs font-medium text-[var(--color-text-on-accent)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--color-error-hover)] active:bg-[var(--color-error-text)]"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  actionHref,
  actionLabel,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="rounded-[var(--radius-xl)] border border-dashed border-[var(--color-border-strong)] bg-[var(--color-bg-surface)] px-6 py-12 text-center">
      <h2 className="text-base font-semibold text-[var(--color-text-primary)]">
        {title}
      </h2>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--color-text-muted)]">
        {description}
      </p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
      {actionHref && actionLabel && (
        <div className="mt-5">
          <Link
            href={actionHref}
            className="inline-flex items-center rounded-[var(--radius-md)] bg-[var(--color-accent-primary)] px-4 py-2 text-xs font-medium text-[var(--color-text-on-accent)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--color-accent-hover)] active:bg-[var(--color-accent-active)]"
          >
            {actionLabel}
          </Link>
        </div>
      )}
    </div>
  );
}

const PRIORITY_STYLES: Record<string, string> = {
  urgent:
    "border-[var(--color-error-border)] bg-[var(--color-error-bg)] text-[var(--color-error-text)]",
  high: "border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] text-[var(--color-warning-text)]",
  medium:
    "border-[var(--color-info-border)] bg-[var(--color-info-bg)] text-[var(--color-info-text)]",
  low: "border-[var(--color-border-default)] bg-[var(--color-bg-muted)] text-[var(--color-text-secondary)]",
};

export function PriorityBadge({ priority }: { priority: string }) {
  const cls =
    PRIORITY_STYLES[priority] ??
    "border-[var(--color-border-default)] bg-[var(--color-bg-muted)] text-[var(--color-text-secondary)]";
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${cls}`}
    >
      {priority}
    </span>
  );
}

const STATUS_STYLES: Record<string, string> = {
  overdue:
    "border-[var(--color-error-border)] bg-[var(--color-error-bg)] text-[var(--color-error-text)]",
  due_soon:
    "border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] text-[var(--color-warning-text)]",
  upcoming:
    "border-[var(--color-info-border)] bg-[var(--color-info-bg)] text-[var(--color-info-text)]",
  paid: "border-[var(--color-success-border)] bg-[var(--color-success-bg)] text-[var(--color-success-text)]",
  completed:
    "border-[var(--color-success-border)] bg-[var(--color-success-bg)] text-[var(--color-success-text)]",
  paused:
    "border-[var(--color-border-default)] bg-[var(--color-bg-muted)] text-[var(--color-text-secondary)]",
  cancelled:
    "border-[var(--color-border-default)] bg-[var(--color-bg-muted)] text-[var(--color-text-muted)]",
  dismissed:
    "border-[var(--color-border-default)] bg-[var(--color-bg-muted)] text-[var(--color-text-muted)]",
  snoozed:
    "border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)] text-[var(--color-accent-primary)]",
  scheduled:
    "border-[var(--color-info-border)] bg-[var(--color-info-bg)] text-[var(--color-info-text)]",
  pending:
    "border-[var(--color-border-default)] bg-[var(--color-bg-muted)] text-[var(--color-text-secondary)]",
  in_progress:
    "border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)] text-[var(--color-accent-primary)]",
  queued:
    "border-[var(--color-info-border)] bg-[var(--color-info-bg)] text-[var(--color-info-text)]",
  processing:
    "border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)] text-[var(--color-accent-primary)]",
  pending_review:
    "border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] text-[var(--color-warning-text)]",
  confirmed:
    "border-[var(--color-success-border)] bg-[var(--color-success-bg)] text-[var(--color-success-text)]",
  rejected:
    "border-[var(--color-border-default)] bg-[var(--color-bg-muted)] text-[var(--color-text-secondary)]",
  failed:
    "border-[var(--color-error-border)] bg-[var(--color-error-bg)] text-[var(--color-error-text)]",
  not_requested:
    "border-[var(--color-border-default)] bg-[var(--color-bg-muted)] text-[var(--color-text-secondary)]",
};

export function StatusBadge({ status }: { status: string }) {
  const cls =
    STATUS_STYLES[status] ??
    "border-[var(--color-border-default)] bg-[var(--color-bg-muted)] text-[var(--color-text-secondary)]";
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${cls}`}
    >
      {status.replace("_", " ")}
    </span>
  );
}
