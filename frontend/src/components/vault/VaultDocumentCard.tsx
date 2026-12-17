import Link from "next/link";
import {
  ArrowUpRight,
  CalendarClock,
  Download,
  FileImage,
  FileText,
  Trash2,
} from "lucide-react";

import { StatusBadge } from "@/components/ui/StateBlocks";
import {
  addDaysToDateKey,
  CATEGORY_LABELS,
  formatBytes,
  getMimeShortLabel,
} from "@/components/vault/vaultConstants";
import {
  formatDateOnly,
  formatDateTimeInTz,
  toLocalDateInputValue,
} from "@/lib/format";
import type { UserPreferences } from "@/types/auth";
import type { DocumentItem } from "@/types/core";

interface VaultDocumentCardProps {
  doc: DocumentItem;
  prefs?: Pick<UserPreferences, "timezone" | "locale" | "date_format">;
  timezone: string;
  busy?: boolean;
  onDownload: (docId: string) => void;
  onDelete: (docId: string) => void;
}

export function VaultDocumentCard({
  doc,
  prefs,
  timezone,
  busy = false,
  onDownload,
  onDelete,
}: VaultDocumentCardProps) {
  const isPdf = doc.mime_type === "application/pdf";
  const Icon = isPdf ? FileText : FileImage;
  const needsReview = doc.extraction_status === "pending_review";

  const todayKey = toLocalDateInputValue(new Date().toISOString(), timezone);
  const next30Key = addDaysToDateKey(todayKey, 30);
  const isExpired = Boolean(
    doc.expiry_date && todayKey && doc.expiry_date < todayKey,
  );
  const isExpiringSoon = Boolean(
    doc.expiry_date &&
      todayKey &&
      next30Key &&
      doc.expiry_date >= todayKey &&
      doc.expiry_date <= next30Key,
  );

  return (
    <li
      className={`flex flex-col gap-3.5 rounded-[var(--radius-xl)] border p-4 shadow-[var(--shadow-xs)] transition-colors duration-[var(--duration-fast)] sm:p-5 lg:flex-row lg:items-center lg:justify-between lg:gap-4 ${
        needsReview
          ? "border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)]/25 hover:border-[var(--color-accent-primary)]/40"
          : "border-[var(--color-border-default)] bg-[var(--color-bg-surface)] hover:border-[var(--color-border-strong)]"
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3.5">
        <span
          aria-hidden="true"
          className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-lg)] border ${
            isPdf
              ? "border-[var(--color-error-border)]/70 bg-[var(--color-error-bg)]/50 text-[var(--color-error-solid)]"
              : "border-[var(--color-info-border)] bg-[var(--color-info-bg)] text-[var(--color-info-solid)]"
          }`}
        >
          <Icon className="h-5 w-5" />
        </span>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/vault/${doc.id}`}
              className="truncate text-sm font-semibold text-[var(--color-text-primary)] transition-colors hover:text-[var(--color-accent-primary)] hover:underline"
            >
              {doc.title}
            </Link>
            <span className="rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-text-secondary)]">
              {CATEGORY_LABELS[doc.document_type] ?? doc.document_type}
            </span>
            <StatusBadge status={doc.extraction_status} />
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--color-text-muted)]">
            <span className="truncate font-medium text-[var(--color-text-secondary)]">
              {doc.original_filename}
            </span>
            <span aria-hidden="true">·</span>
            <span className="rounded-[var(--radius-sm)] bg-[var(--color-bg-muted)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--color-text-secondary)]">
              {getMimeShortLabel(doc.mime_type)}
            </span>
            <span>{formatBytes(doc.file_size_bytes)}</span>
            <span aria-hidden="true">·</span>
            <span>
              Uploaded {formatDateTimeInTz(doc.created_at, prefs, false)}
            </span>
            {doc.expiry_date && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    isExpired
                      ? "text-[var(--color-error-text)]"
                      : isExpiringSoon
                        ? "text-[var(--color-warning-text)]"
                        : "text-[var(--color-text-secondary)]"
                  }`}
                >
                  <CalendarClock className="h-3 w-3" aria-hidden="true" />
                  {isExpired ? "Expired" : "Expires"}{" "}
                  {formatDateOnly(doc.expiry_date, prefs)}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--color-border-subtle)] pt-3 lg:shrink-0 lg:border-t-0 lg:pt-0">
        <Link
          href={`/vault/${doc.id}`}
          className={`inline-flex h-8 items-center gap-1 rounded-[var(--radius-md)] px-3 text-xs font-medium transition-colors duration-[var(--duration-fast)] ${
            needsReview
              ? "bg-[var(--color-accent-primary)] text-[var(--color-text-on-accent)] shadow-[var(--shadow-xs)] hover:bg-[var(--color-accent-hover)]"
              : "border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] text-[var(--color-text-primary)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-subtle)]"
          }`}
        >
          <span>{needsReview ? "Review AI" : "Open"}</span>
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>

        <button
          type="button"
          disabled={busy}
          onClick={() => onDownload(doc.id)}
          aria-label={`Download ${doc.title}`}
          title="Secure download"
          className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--color-bg-muted)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => onDelete(doc.id)}
          aria-label={`Delete ${doc.title}`}
          title="Delete document"
          className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--color-error-bg)] hover:text-[var(--color-error-solid)] disabled:opacity-50"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}
