"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";

import { useUserProfile } from "@/components/layout/UserProfileContext";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormField, Input, Select, Textarea } from "@/components/ui/Input";
import {
  ErrorBanner,
  LoadingState,
  StatusBadge,
} from "@/components/ui/StateBlocks";
import {
  CATEGORY_LABELS,
  formatBytes,
  getMimeShortLabel,
} from "@/components/vault/vaultConstants";
import { documentsApi, extractionsApi, resolveSignedUrl } from "@/lib/api-client";
import { formatDateTimeInTz } from "@/lib/format";
import type {
  BillingCycle,
  DocumentCategory,
  DocumentExtraction,
  DocumentItem,
  ExtractedFields,
} from "@/types/core";

function hasExtractedValue(value: string | null | undefined): boolean {
  return value !== null && value !== undefined && value.trim() !== "";
}

function ConfidencePill({
  score,
  applicable = true,
  hasValue = true,
}: {
  score: number | null | undefined;
  applicable?: boolean;
  hasValue?: boolean;
}) {
  if (!applicable) {
    return (
      <span className="rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-muted)] px-2 py-0.5 text-[11px] text-[var(--color-text-muted)]">
        N/A
      </span>
    );
  }
  if (!hasValue || score === undefined || score === null || Number.isNaN(score)) {
    return (
      <span className="rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-muted)] px-2 py-0.5 text-[11px] text-[var(--color-text-muted)]">
        No score
      </span>
    );
  }
  const pct = Math.round(score * 100);
  if (score < 0.75) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-warning-text)]">
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        {pct}% · Verify
      </span>
    );
  }
  return (
    <span className="rounded-full border border-[var(--color-success-border)] bg-[var(--color-success-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-success-text)]">
      {pct}%
    </span>
  );
}

export default function DocumentDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const profile = useUserProfile();
  const prefs = profile?.preferences;
  const defaultCurrency = prefs?.currency_code ?? "INR";

  const [doc, setDoc] = useState<DocumentItem | null>(null);
  const [extraction, setExtraction] = useState<DocumentExtraction | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [urlExpiresIn, setUrlExpiresIn] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [metaTitle, setMetaTitle] = useState("");
  const [metaType, setMetaType] = useState<DocumentCategory>("other");
  const [metaDocDate, setMetaDocDate] = useState("");
  const [metaExpiryDate, setMetaExpiryDate] = useState("");
  const [metaNotes, setMetaNotes] = useState("");
  const [savingMeta, setSavingMeta] = useState(false);

  const [fields, setFields] = useState<ExtractedFields>({});
  const [createBill, setCreateBill] = useState(false);
  const [createTask, setCreateTask] = useState(false);
  const [createReminder, setCreateReminder] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await documentsApi.get(params.id);
      setDoc(d);
      setMetaTitle(d.title);
      setMetaType(d.document_type);
      setMetaDocDate(d.document_date ?? "");
      setMetaExpiryDate(d.expiry_date ?? "");
      setMetaNotes(d.notes ?? "");

      const signed = await documentsApi.getDownloadUrl(d.id);
      setPreviewUrl(resolveSignedUrl(signed));
      setUrlExpiresIn(signed.expires_in);

      if (d.latest_extraction) {
        const ext = await documentsApi.getExtraction(d.id);
        setExtraction(ext);
        setFields(ext.extracted_json);
        setCreateBill(ext.extracted_json.suggested_action === "bill");
        setCreateTask(ext.extracted_json.suggested_action === "task");
        setCreateReminder(ext.extracted_json.suggested_action === "reminder");
      } else {
        setExtraction(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load document");
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleRefreshSignedUrl() {
    if (!doc) return;
    setError(null);
    try {
      const signed = await documentsApi.getDownloadUrl(doc.id);
      setPreviewUrl(resolveSignedUrl(signed));
      setUrlExpiresIn(signed.expires_in);
      setActionMsg("Signed preview link refreshed.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to refresh signed URL",
      );
    }
  }

  async function handleSaveMetadata(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!doc) return;
    if (!metaTitle.trim()) {
      setError("Document title is required.");
      return;
    }
    setSavingMeta(true);
    setError(null);
    setActionMsg(null);
    try {
      const updated = await documentsApi.update(doc.id, {
        title: metaTitle.trim(),
        document_type: metaType,
        document_date: metaDocDate || null,
        expiry_date: metaExpiryDate || null,
        notes: metaNotes.trim() || null,
      });
      setDoc(updated);
      setActionMsg("Document details updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update document");
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleTriggerExtraction() {
    if (!doc) return;
    setSubmitting(true);
    setError(null);
    setActionMsg(null);
    try {
      const res = await documentsApi.triggerExtraction(doc.id);
      setDoc({
        ...doc,
        extraction_status:
          res.extraction_status as DocumentItem["extraction_status"],
      });
      setActionMsg(
        "Extraction queued. Refresh in a moment to review results.",
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not trigger extraction",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleCancelReviewEdits() {
    if (!extraction) return;
    setError(null);
    setFields(extraction.extracted_json);
    setCreateBill(extraction.extracted_json.suggested_action === "bill");
    setCreateTask(extraction.extracted_json.suggested_action === "task");
    setCreateReminder(
      extraction.extracted_json.suggested_action === "reminder",
    );
    setActionMsg("Unsaved extraction edits discarded.");
  }

  async function handleConfirm() {
    if (!doc || !extraction) return;
    setSubmitting(true);
    setError(null);
    setActionMsg(null);
    try {
      if (
        createBill &&
        (!fields.amount || Number(fields.amount) <= 0 || !fields.due_date)
      ) {
        setError("Amount and due date are required to create a linked bill.");
        setSubmitting(false);
        return;
      }

      const result = await extractionsApi.confirm(extraction.id, {
        extracted_json: fields,
        update_document: {
          title: fields.title || doc.title,
          document_type: fields.document_type || doc.document_type,
          document_date: fields.document_date || null,
          expiry_date: fields.expiry_date || null,
        },
        create_bill: createBill
          ? {
              title: fields.title || doc.title,
              vendor_name: fields.vendor_name || null,
              category: fields.suggested_category || "utilities",
              amount: String(fields.amount),
              currency_code: fields.currency_code || defaultCurrency,
              billing_cycle:
                (fields.billing_cycle as BillingCycle) || "monthly",
              due_date: fields.due_date as string,
            }
          : null,
        create_task: createTask
          ? {
              title: `Follow up: ${fields.title || doc.title}`,
              priority: "medium",
              due_date: fields.due_date || fields.expiry_date || null,
            }
          : null,
        create_reminder: createReminder
          ? {
              title: `Reminder: ${fields.title || doc.title}`,
              remind_date:
                fields.due_date ||
                fields.expiry_date ||
                new Date().toISOString().slice(0, 10),
            }
          : null,
      });
      setActionMsg(
        `Confirmed!${result.created_bill_id ? " Bill created." : ""}${
          result.created_task_id ? " Task created." : ""
        }${result.created_reminder_id ? " Reminder created." : ""}`,
      );
      await loadAll();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to confirm extraction",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReject() {
    if (!extraction) return;
    setSubmitting(true);
    setError(null);
    setActionMsg(null);
    try {
      await extractionsApi.reject(extraction.id);
      setActionMsg(
        "Extraction rejected. Your document remains safely stored in the vault.",
      );
      await loadAll();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reject extraction",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!doc) return;
    setDeleting(true);
    setError(null);
    try {
      await documentsApi.delete(doc.id);
      router.replace("/vault");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete document",
      );
      setDeleting(false);
    }
  }

  if (loading) {
    return <LoadingState label="Loading document details..." />;
  }

  if (!doc) {
    return (
      <ErrorBanner
        message={error ?? "Document not found"}
        onRetry={() => void loadAll()}
      />
    );
  }

  const isReviewable = extraction?.status === "pending_review";
  const scores = extraction?.confidence_scores ?? {};

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <Link
            href="/vault"
            className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] transition-colors hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-subtle)] hover:text-[var(--color-text-primary)]"
            aria-label="Back to vault"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-xl font-semibold text-[var(--color-text-primary)] sm:text-2xl">
                {doc.title}
              </h1>
              <span className="rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-text-secondary)]">
                {CATEGORY_LABELS[doc.document_type] ?? doc.document_type}
              </span>
              <StatusBadge status={doc.extraction_status} />
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--color-text-muted)]">
              <span>{doc.original_filename}</span>
              <span aria-hidden="true">·</span>
              <span>{getMimeShortLabel(doc.mime_type)}</span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(doc.file_size_bytes)}</span>
              <span aria-hidden="true">·</span>
              <span>
                Uploaded {formatDateTimeInTz(doc.created_at, prefs, false)}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {previewUrl && (
            <a
              href={previewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-3.5 text-xs font-medium text-[var(--color-text-primary)] transition-colors hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-subtle)]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download
            </a>
          )}
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={() => setConfirmDeleteOpen((prev) => !prev)}
            className="border-[var(--color-error-border)] text-[var(--color-error-text)] hover:bg-[var(--color-error-bg)]"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete
          </Button>
        </div>
      </header>

      {confirmDeleteOpen && (
        <div
          role="alertdialog"
          aria-labelledby="confirm-delete-title"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-xl)] border border-[var(--color-error-border)] bg-[var(--color-error-bg)] px-5 py-4"
        >
          <div>
            <h2
              id="confirm-delete-title"
              className="text-sm font-semibold text-[var(--color-error-text)]"
            >
              Delete &ldquo;{doc.title}&rdquo;?
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-error-text)]/90">
              This removes the document from your private vault.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={deleting}
              onClick={() => setConfirmDeleteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              loading={deleting}
              onClick={() => void handleDelete()}
            >
              Confirm Delete
            </Button>
          </div>
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={() => void loadAll()} />}
      {actionMsg && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-[var(--radius-xl)] border border-[var(--color-success-border)] bg-[var(--color-success-bg)] px-4 py-3 text-sm text-[var(--color-success-text)]"
        >
          {actionMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Card padding="md">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
                  Document Preview
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] px-2 py-0.5 text-[11px] text-[var(--color-text-secondary)]">
                  <ShieldCheck
                    className="h-3 w-3 text-[var(--color-success-solid)]"
                    aria-hidden="true"
                  />
                  Private signed access
                </span>
              </div>

              <button
                type="button"
                onClick={() => void handleRefreshSignedUrl()}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-accent-primary)] hover:text-[var(--color-accent-hover)]"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Refresh link
              </button>
            </div>

            {previewUrl ? (
              <>
                {doc.mime_type === "application/pdf" ? (
                  <iframe
                    title={doc.title}
                    src={previewUrl}
                    className="h-96 w-full rounded-[var(--radius-lg)] border border-[var(--color-border-default)]"
                  />
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={previewUrl}
                    alt={doc.title}
                    className="max-h-96 w-full rounded-[var(--radius-lg)] border border-[var(--color-border-default)] object-contain"
                  />
                )}
                {urlExpiresIn !== null && (
                  <p className="mt-2 text-[11px] text-[var(--color-text-muted)]">
                    Signed preview URL expires in {urlExpiresIn}s. No public link
                    is created.
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm text-[var(--color-text-muted)]">
                Preview unavailable.
              </p>
            )}
          </Card>

          <Card padding="lg">
            <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
              Document Metadata
            </h2>
            <form onSubmit={handleSaveMetadata} className="mt-4 space-y-4">
              <FormField label="Title" htmlFor="meta-title" required>
                <Input
                  id="meta-title"
                  type="text"
                  required
                  maxLength={200}
                  value={metaTitle}
                  onChange={(e) => setMetaTitle(e.target.value)}
                />
              </FormField>

              <div className="grid gap-3 sm:grid-cols-3">
                <FormField label="Category" htmlFor="meta-type">
                  <Select
                    id="meta-type"
                    value={metaType}
                    onChange={(e) =>
                      setMetaType(e.target.value as DocumentCategory)
                    }
                  >
                    {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
                      <option key={val} value={val}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </FormField>

                <FormField label="Document Date" htmlFor="meta-doc-date">
                  <Input
                    id="meta-doc-date"
                    type="date"
                    value={metaDocDate}
                    onChange={(e) => setMetaDocDate(e.target.value)}
                  />
                </FormField>

                <FormField label="Expiry Date" htmlFor="meta-exp-date">
                  <Input
                    id="meta-exp-date"
                    type="date"
                    value={metaExpiryDate}
                    onChange={(e) => setMetaExpiryDate(e.target.value)}
                  />
                </FormField>
              </div>

              <FormField label="Notes" htmlFor="meta-notes">
                <Textarea
                  id="meta-notes"
                  rows={2}
                  maxLength={5000}
                  value={metaNotes}
                  onChange={(e) => setMetaNotes(e.target.value)}
                />
              </FormField>

              <Button type="submit" variant="primary" loading={savingMeta}>
                {savingMeta ? "Saving..." : "Save Metadata"}
              </Button>
            </form>
          </Card>
        </div>

        <Card padding="lg">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border-subtle)] pb-4">
            <div className="flex items-center gap-2">
              <Sparkles
                className="h-4 w-4 text-[var(--color-warning-solid)]"
                aria-hidden="true"
              />
              <h2 className="text-base font-semibold text-[var(--color-text-primary)]">
                AI Extraction &amp; Review
              </h2>
            </div>

            {(doc.extraction_status === "not_requested" ||
              doc.extraction_status === "failed" ||
              doc.extraction_status === "rejected") && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={submitting}
                onClick={() => void handleTriggerExtraction()}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Run Extraction
              </Button>
            )}

            {(doc.extraction_status === "queued" ||
              doc.extraction_status === "processing") && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadAll()}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Refresh Status
              </Button>
            )}
          </div>

          {!extraction ? (
            <div className="mt-4 rounded-[var(--radius-lg)] border border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] p-4 text-sm text-[var(--color-text-secondary)]">
              {doc.extraction_status === "queued" ||
              doc.extraction_status === "processing" ? (
                <div className="flex items-start gap-2.5">
                  <Clock
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-accent-primary)]"
                    aria-hidden="true"
                  />
                  <p>
                    AI extraction is currently {doc.extraction_status} in the
                    background. Click Refresh Status in a moment to review
                    results.
                  </p>
                </div>
              ) : (
                <p>
                  No AI extraction results yet. You can run extraction above or
                  manage this document manually.
                </p>
              )}
            </div>
          ) : extraction.status === "failed" ? (
            <div className="mt-4 rounded-[var(--radius-lg)] border border-[var(--color-error-border)] bg-[var(--color-error-bg)] p-4 text-sm text-[var(--color-error-text)]">
              {extraction.error_message ||
                "AI extraction could not be completed. You can retry or enter details manually."}
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {extraction.status === "confirmed" && (
                <div className="rounded-[var(--radius-lg)] border border-[var(--color-success-border)] bg-[var(--color-success-bg)] px-3.5 py-2.5 text-xs text-[var(--color-success-text)]">
                  Confirmed and saved
                  {extraction.reviewed_at
                    ? ` · ${formatDateTimeInTz(extraction.reviewed_at, prefs)}`
                    : ""}
                  .
                </div>
              )}

              {extraction.status === "rejected" && (
                <div className="rounded-[var(--radius-lg)] border border-[var(--color-border-default)] bg-[var(--color-bg-muted)] px-3.5 py-2.5 text-xs text-[var(--color-text-secondary)]">
                  This extraction was rejected. No records were created.
                </div>
              )}

              {isReviewable && (
                <p className="rounded-[var(--radius-lg)] border border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)]/40 px-3.5 py-2.5 text-xs text-[var(--color-text-primary)]">
                  Review and edit extracted fields below. Nothing is created in
                  LifeOS until you click <strong>Confirm &amp; Save</strong>.
                </p>
              )}

              {fields.summary && (
                <div className="rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] px-3.5 py-2.5 text-xs text-[var(--color-text-secondary)]">
                  <span className="font-semibold text-[var(--color-text-primary)]">
                    Summary:{" "}
                  </span>
                  {fields.summary}
                </div>
              )}

              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="ext-title"
                      className="text-xs font-medium text-[var(--color-text-primary)]"
                    >
                      Extracted Title
                    </label>
                    <ConfidencePill
                      score={scores.title}
                      hasValue={hasExtractedValue(fields.title)}
                    />
                  </div>
                  <Input
                    id="ext-title"
                    type="text"
                    disabled={!isReviewable}
                    value={fields.title ?? ""}
                    onChange={(e) =>
                      setFields({ ...fields, title: e.target.value })
                    }
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="ext-vendor"
                        className="text-xs font-medium text-[var(--color-text-primary)]"
                      >
                        Provider / Vendor
                      </label>
                      <ConfidencePill
                        score={scores.vendor_name}
                        hasValue={hasExtractedValue(fields.vendor_name)}
                      />
                    </div>
                    <Input
                      id="ext-vendor"
                      type="text"
                      disabled={!isReviewable}
                      value={fields.vendor_name ?? ""}
                      onChange={(e) =>
                        setFields({ ...fields, vendor_name: e.target.value })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="ext-amount"
                        className="text-xs font-medium text-[var(--color-text-primary)]"
                      >
                        Amount ({fields.currency_code || defaultCurrency})
                      </label>
                      <ConfidencePill
                        score={scores.amount}
                        applicable={
                          fields.document_type !== "education" ||
                          hasExtractedValue(fields.amount)
                        }
                        hasValue={hasExtractedValue(fields.amount)}
                      />
                    </div>
                    <Input
                      id="ext-amount"
                      type="text"
                      inputMode="decimal"
                      disabled={!isReviewable}
                      value={fields.amount ?? ""}
                      placeholder="Not found"
                      onChange={(e) =>
                        setFields({ ...fields, amount: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="ext-due"
                        className="text-xs font-medium text-[var(--color-text-primary)]"
                      >
                        Due Date
                      </label>
                      <ConfidencePill
                        score={scores.due_date}
                        applicable={
                          fields.document_type !== "education" ||
                          hasExtractedValue(fields.due_date)
                        }
                        hasValue={hasExtractedValue(fields.due_date)}
                      />
                    </div>
                    <Input
                      id="ext-due"
                      type="date"
                      disabled={!isReviewable}
                      value={fields.due_date ?? ""}
                      onChange={(e) =>
                        setFields({ ...fields, due_date: e.target.value })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="ext-exp"
                        className="text-xs font-medium text-[var(--color-text-primary)]"
                      >
                        Expiry / Renewal Date
                      </label>
                      <ConfidencePill
                        score={scores.expiry_date}
                        hasValue={hasExtractedValue(fields.expiry_date)}
                      />
                    </div>
                    <Input
                      id="ext-exp"
                      type="date"
                      disabled={!isReviewable}
                      value={fields.expiry_date ?? ""}
                      onChange={(e) =>
                        setFields({ ...fields, expiry_date: e.target.value })
                      }
                    />
                  </div>
                </div>
              </div>

              {isReviewable && (
                <div className="space-y-3 border-t border-[var(--color-border-subtle)] pt-4">
                  <p className="text-xs font-semibold text-[var(--color-text-primary)]">
                    Optional: Create linked records on confirmation
                  </p>
                  <div className="flex flex-wrap gap-4 text-xs text-[var(--color-text-secondary)]">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={createBill}
                        onChange={(e) => setCreateBill(e.target.checked)}
                        className="h-4 w-4 accent-[var(--color-accent-primary)]"
                      />
                      Create Bill
                    </label>
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={createTask}
                        onChange={(e) => setCreateTask(e.target.checked)}
                        className="h-4 w-4 accent-[var(--color-accent-primary)]"
                      />
                      Create Task
                    </label>
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={createReminder}
                        onChange={(e) => setCreateReminder(e.target.checked)}
                        className="h-4 w-4 accent-[var(--color-accent-primary)]"
                      />
                      Create Reminder
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <Button
                      type="button"
                      variant="primary"
                      loading={submitting}
                      onClick={() => void handleConfirm()}
                      className="bg-[var(--color-success-solid)] hover:bg-teal-700 active:bg-teal-800"
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Confirm &amp; Save
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      disabled={submitting}
                      onClick={handleCancelReviewEdits}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Cancel
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      disabled={submitting}
                      onClick={() => void handleReject()}
                      className="text-[var(--color-error-text)] hover:bg-[var(--color-error-bg)] hover:text-[var(--color-error-text)]"
                    >
                      <XCircle className="h-4 w-4" aria-hidden="true" />
                      Reject
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
