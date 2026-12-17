import { CalendarClock, FileText, ShieldCheck, Sparkles } from "lucide-react";

import { addDaysToDateKey } from "@/components/vault/vaultConstants";
import { toLocalDateInputValue } from "@/lib/format";
import type { DocumentItem } from "@/types/core";

interface VaultSummaryCardsProps {
  documents: DocumentItem[];
  totalCount: number;
  timezone: string;
}

export function VaultSummaryCards({
  documents,
  totalCount,
  timezone,
}: VaultSummaryCardsProps) {
  const pendingReviewCount = documents.filter(
    (doc) => doc.extraction_status === "pending_review",
  ).length;
  const activeProcessingCount = documents.filter(
    (doc) =>
      doc.extraction_status === "queued" ||
      doc.extraction_status === "processing",
  ).length;

  const todayKey = toLocalDateInputValue(new Date().toISOString(), timezone);
  const next30Key = addDaysToDateKey(todayKey, 30);

  let expiredCount = 0;
  let expiringSoonCount = 0;
  for (const doc of documents) {
    if (!doc.expiry_date || !todayKey || !next30Key) continue;
    if (doc.expiry_date < todayKey) {
      expiredCount += 1;
    } else if (doc.expiry_date <= next30Key) {
      expiringSoonCount += 1;
    }
  }
  const totalExpiringCount = expiredCount + expiringSoonCount;

  return (
    <section
      aria-label="Document vault summary"
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      <div className="flex flex-col justify-between rounded-[var(--radius-xl)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] p-5 shadow-[var(--shadow-xs)]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
            Total Documents
          </span>
          <FileText
            className="h-4 w-4 text-[var(--color-accent-primary)]"
            aria-hidden="true"
          />
        </div>
        <div className="mt-4">
          <p className="text-3xl font-semibold tracking-tight tabular-nums text-[var(--color-text-primary)]">
            {totalCount}
          </p>
          <p className="mt-1.5 inline-flex items-center gap-1 text-xs text-[var(--color-text-secondary)]">
            <ShieldCheck
              className="h-3.5 w-3.5 text-[var(--color-success-solid)]"
              aria-hidden="true"
            />
            Private encrypted storage
          </p>
        </div>
      </div>

      <div
        className={`flex flex-col justify-between rounded-[var(--radius-xl)] border p-5 shadow-[var(--shadow-xs)] ${
          pendingReviewCount > 0
            ? "border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)]/45"
            : "border-[var(--color-border-default)] bg-[var(--color-bg-surface)]"
        }`}
      >
        <div className="flex items-center justify-between">
          <span
            className={`text-xs font-semibold uppercase tracking-wider ${
              pendingReviewCount > 0
                ? "text-[var(--color-accent-primary)]"
                : "text-[var(--color-text-muted)]"
            }`}
          >
            Pending AI Review
          </span>
          <Sparkles
            className={`h-4 w-4 ${
              pendingReviewCount > 0
                ? "text-[var(--color-accent-primary)]"
                : "text-[var(--color-text-subtle)]"
            }`}
            aria-hidden="true"
          />
        </div>
        <div className="mt-4">
          <p className="text-3xl font-semibold tracking-tight tabular-nums text-[var(--color-text-primary)]">
            {pendingReviewCount}
          </p>
          <p className="mt-1.5 text-xs text-[var(--color-text-secondary)]">
            {activeProcessingCount > 0
              ? `${activeProcessingCount} currently processing`
              : pendingReviewCount > 0
                ? "Awaiting your confirmation"
                : "No extractions awaiting review"}
          </p>
        </div>
      </div>

      <div
        className={`flex flex-col justify-between rounded-[var(--radius-xl)] border p-5 shadow-[var(--shadow-xs)] sm:col-span-2 lg:col-span-1 ${
          expiredCount > 0
            ? "border-[var(--color-error-border)] bg-[var(--color-error-bg)]/45"
            : expiringSoonCount > 0
              ? "border-[var(--color-warning-border)] bg-[var(--color-warning-bg)]/45"
              : "border-[var(--color-border-default)] bg-[var(--color-bg-surface)]"
        }`}
      >
        <div className="flex items-center justify-between">
          <span
            className={`text-xs font-semibold uppercase tracking-wider ${
              expiredCount > 0
                ? "text-[var(--color-error-text)]"
                : expiringSoonCount > 0
                  ? "text-[var(--color-warning-text)]"
                  : "text-[var(--color-text-muted)]"
            }`}
          >
            Expiring Documents
          </span>
          <CalendarClock
            className={`h-4 w-4 ${
              expiredCount > 0
                ? "text-[var(--color-error-solid)]"
                : expiringSoonCount > 0
                  ? "text-[var(--color-warning-solid)]"
                  : "text-[var(--color-text-subtle)]"
            }`}
            aria-hidden="true"
          />
        </div>
        <div className="mt-4">
          <p className="text-3xl font-semibold tracking-tight tabular-nums text-[var(--color-text-primary)]">
            {totalExpiringCount}
          </p>
          <p className="mt-1.5 text-xs text-[var(--color-text-secondary)]">
            {expiredCount > 0
              ? `${expiredCount} expired · ${expiringSoonCount} due within 30d`
              : expiringSoonCount > 0
                ? `${expiringSoonCount} expiring within 30 days`
                : "No documents expiring in 30 days"}
          </p>
        </div>
      </div>
    </section>
  );
}
