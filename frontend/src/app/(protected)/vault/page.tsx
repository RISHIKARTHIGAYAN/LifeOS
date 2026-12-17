"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";

import { useUserProfile } from "@/components/layout/UserProfileContext";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
} from "@/components/ui/StateBlocks";
import {
  ALLOWED_UPLOAD_TYPES,
  CATEGORY_LABELS,
  MAX_UPLOAD_BYTES,
} from "@/components/vault/vaultConstants";
import { VaultDocumentCard } from "@/components/vault/VaultDocumentCard";
import { VaultSummaryCards } from "@/components/vault/VaultSummaryCards";
import { VaultUploadCard } from "@/components/vault/VaultUploadCard";
import { documentsApi, resolveSignedUrl } from "@/lib/api-client";
import type {
  DocumentCategory,
  DocumentItem,
  TrashDocumentItem,
} from "@/types/core";

export default function VaultPage() {
  const profile = useUserProfile();
  const prefs = profile?.preferences;
  const tz = prefs?.timezone ?? "Asia/Kolkata";
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [summaryDocs, setSummaryDocs] = useState<DocumentItem[]>([]);
  const [serverTotal, setServerTotal] = useState(0);
  const [summaryTotal, setSummaryTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  const [activeTab, setActiveTab] = useState<"active" | "trash">("active");
  const [trashItems, setTrashItems] = useState<TrashDocumentItem[]>([]);
  const [trashLoading, setTrashLoading] = useState(false);
  const [trashError, setTrashError] = useState<string | null>(null);
  const [confirmPermanentId, setConfirmPermanentId] = useState<string | null>(
    null,
  );
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [emptyingTrash, setEmptyingTrash] = useState(false);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [dragActive, setDragActive] = useState(false);
  const [uploadCategory, setUploadCategory] = useState<DocumentCategory>("bill");
  const [uploadTitle, setUploadTitle] = useState("");
  const [autoExtract, setAutoExtract] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [failedFile, setFailedFile] = useState<File | null>(null);

  const fetchDocuments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await documentsApi.list({
        q: search.trim() || undefined,
        document_type: categoryFilter || undefined,
        extraction_status: statusFilter || undefined,
        limit: 100,
      });
      setDocuments(res.items);
      setServerTotal(res.total);
      if (!search.trim() && !categoryFilter && !statusFilter) {
        setSummaryDocs(res.items);
        setSummaryTotal(res.total);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load documents");
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, statusFilter]);

  const fetchTrash = useCallback(async () => {
    if (typeof documentsApi.listTrash !== "function") return;
    setTrashLoading(true);
    setTrashError(null);
    try {
      const res = await documentsApi.listTrash();
      setTrashItems(res.items);
    } catch (err) {
      setTrashError(
        err instanceof Error ? err.message : "Failed to load trash",
      );
    } finally {
      setTrashLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchDocuments();
  }, [fetchDocuments]);

  useEffect(() => {
    if (activeTab === "trash") {
      void fetchTrash();
    }
  }, [activeTab, fetchTrash]);

  async function handleFileUpload(file: File) {
    setUploadError(null);
    setUploadMessage(null);
    setFailedFile(null);

    if (file.size === 0) {
      setUploadError("Selected file is empty.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError("File exceeds the 10 MB maximum upload limit.");
      return;
    }
    if (file.type && !ALLOWED_UPLOAD_TYPES.has(file.type)) {
      setUploadError(
        "Unsupported format. Please upload PDF, JPEG, PNG, or WebP.",
      );
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("document_type", uploadCategory);
      formData.append("auto_extract", String(autoExtract));
      if (uploadTitle.trim()) {
        formData.append("title", uploadTitle.trim());
      }

      const created = await documentsApi.upload(formData);
      setDocuments((prev) => [created, ...prev]);
      setSummaryDocs((prev) => [created, ...prev]);
      setServerTotal((prev) => prev + 1);
      setSummaryTotal((prev) => prev + 1);
      setUploadTitle("");
      const msg = autoExtract
        ? `"${created.title}" uploaded and queued for AI extraction.`
        : `"${created.title}" saved to your private vault.`;
      setUploadMessage(msg);
    } catch (err) {
      setFailedFile(file);
      setUploadError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  async function handleQuickDownload(docId: string) {
    setBusyId(docId);
    setError(null);
    try {
      const signed = await documentsApi.getDownloadUrl(docId);
      window.open(resolveSignedUrl(signed), "_blank", "noopener,noreferrer");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to generate download URL",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(docId: string) {
    const target = documents.find((d) => d.id === docId);
    setBusyId(docId);
    setError(null);
    try {
      await documentsApi.delete(docId);
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
      setSummaryDocs((prev) => prev.filter((d) => d.id !== docId));
      setServerTotal((prev) => Math.max(0, prev - 1));
      setSummaryTotal((prev) => Math.max(0, prev - 1));
      if (target) {
        setLiveAnnouncement(`Moved "${target.title}" to Trash.`);
      }
      void fetchTrash();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete document",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestore(docId: string) {
    if (busyId) return;
    const target = trashItems.find((t) => t.id === docId);
    setBusyId(docId);
    setTrashError(null);
    try {
      await documentsApi.restore(docId);
      setTrashItems((prev) => prev.filter((t) => t.id !== docId));
      if (target) {
        setLiveAnnouncement(`Restored "${target.title}" to Vault.`);
      }
      await fetchDocuments();
    } catch (err) {
      setTrashError(
        err instanceof Error ? err.message : "Failed to restore document",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handlePermanentDelete(docId: string) {
    if (busyId) return;
    const target = trashItems.find((t) => t.id === docId);
    setBusyId(docId);
    setTrashError(null);
    try {
      await documentsApi.permanentDelete(docId);
      setTrashItems((prev) => prev.filter((t) => t.id !== docId));
      setConfirmPermanentId(null);
      if (target) {
        setLiveAnnouncement(`Permanently deleted "${target.title}".`);
      }
    } catch (err) {
      setTrashError(
        err instanceof Error
          ? err.message
          : "Failed to permanently delete document",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleEmptyTrash() {
    if (emptyingTrash) return;
    setEmptyingTrash(true);
    setTrashError(null);
    try {
      await documentsApi.emptyTrash();
      setTrashItems([]);
      setConfirmEmptyTrash(false);
      setLiveAnnouncement("Emptied document trash.");
    } catch (err) {
      setTrashError(
        err instanceof Error ? err.message : "Failed to empty trash",
      );
    } finally {
      setEmptyingTrash(false);
    }
  }

  function clearFilters() {
    setSearch("");
    setCategoryFilter("");
    setStatusFilter("");
  }

  const hasActiveFilters = Boolean(
    search.trim() || categoryFilter || statusFilter,
  );
  const kpiDocs = hasActiveFilters ? summaryDocs : documents;
  const kpiTotal = hasActiveFilters
    ? Math.max(summaryTotal, summaryDocs.length)
    : Math.max(serverTotal, documents.length);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="sr-only" aria-live="polite" role="status">
        {liveAnnouncement}
      </div>

      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text-primary)]">
            Document Vault
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            Private storage for bills, warranties, receipts, and insurance
            policies (max 10 MB).
          </p>
        </div>

        <Button
          type="button"
          variant="primary"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="w-full sm:w-auto"
        >
          <UploadCloud className="h-4 w-4" aria-hidden="true" />
          Upload Document
        </Button>
      </header>

      <div
        role="tablist"
        aria-label="Vault views"
        className="flex items-center gap-2 border-b border-[var(--color-border-subtle)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "active"}
          onClick={() => setActiveTab("active")}
          className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === "active"
              ? "border-[var(--color-accent-primary)] text-[var(--color-text-primary)]"
              : "border-transparent text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
          }`}
        >
          Active Documents
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "trash"}
          onClick={() => setActiveTab("trash")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === "trash"
              ? "border-[var(--color-accent-primary)] text-[var(--color-text-primary)]"
              : "border-transparent text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
          }`}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Trash
          {trashItems.length > 0 && (
            <span className="rounded-full bg-[var(--color-surface-muted)] px-2 py-0.5 text-xs text-[var(--color-text-secondary)]">
              {trashItems.length}
            </span>
          )}
        </button>
      </div>

      {activeTab === "trash" ? (
        <section aria-label="Document Trash" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-[var(--color-text-secondary)]">
              Deleted documents are kept for 30 days before automatic
              permanent removal.
            </p>
            {trashItems.length > 0 && (
              <Button
                type="button"
                variant="danger"
                disabled={emptyingTrash || Boolean(busyId)}
                onClick={() => setConfirmEmptyTrash(true)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Empty Trash
              </Button>
            )}
          </div>

          {confirmEmptyTrash && (
            <Card padding="sm" className="border-[var(--color-danger)]">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-[var(--color-text-primary)]">
                  Permanently delete all {trashItems.length} document
                  {trashItems.length === 1 ? "" : "s"} in Trash? This cannot be
                  undone.
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={emptyingTrash}
                    onClick={() => setConfirmEmptyTrash(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    disabled={emptyingTrash}
                    onClick={() => void handleEmptyTrash()}
                  >
                    {emptyingTrash ? "Emptying..." : "Confirm Empty Trash"}
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {trashError && (
            <ErrorBanner
              message={trashError}
              onRetry={() => void fetchTrash()}
            />
          )}

          {trashLoading ? (
            <LoadingState label="Loading trash..." />
          ) : trashItems.length === 0 ? (
            <EmptyState
              title="Trash is empty"
              description="Documents you delete will appear here for 30 days before permanent removal."
            />
          ) : (
            <ul className="space-y-3">
              {trashItems.map((item) => {
                const isBusy = busyId === item.id;
                const isConfirming = confirmPermanentId === item.id;
                const deletedLabel = item.deleted_at
                  ? new Date(item.deleted_at).toLocaleDateString()
                  : "Unknown";
                return (
                  <li key={item.id}>
                    <Card padding="sm">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate font-medium text-[var(--color-text-primary)]">
                              {item.title}
                            </span>
                            <span className="rounded-md bg-[var(--color-surface-muted)] px-2 py-0.5 text-xs text-[var(--color-text-secondary)]">
                              {CATEGORY_LABELS[item.document_type] ??
                                item.document_type}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--color-text-muted)]">
                            Deleted on {deletedLabel} ·{" "}
                            {item.days_remaining}{" "}
                            {item.days_remaining === 1 ? "day" : "days"}{" "}
                            remaining
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            disabled={isBusy || emptyingTrash}
                            onClick={() => void handleRestore(item.id)}
                          >
                            <RotateCcw
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                            Restore
                          </Button>
                          {isConfirming ? (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                disabled={isBusy}
                                onClick={() => setConfirmPermanentId(null)}
                              >
                                Cancel
                              </Button>
                              <Button
                                type="button"
                                variant="danger"
                                disabled={isBusy}
                                onClick={() =>
                                  void handlePermanentDelete(item.id)
                                }
                              >
                                Confirm Permanent Delete
                              </Button>
                            </>
                          ) : (
                            <Button
                              type="button"
                              variant="danger"
                              disabled={isBusy || emptyingTrash}
                              onClick={() => setConfirmPermanentId(item.id)}
                            >
                              <Trash2
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                              Permanently Delete
                            </Button>
                          )}
                        </div>
                      </div>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : (
        <>

      <VaultSummaryCards
        documents={kpiDocs}
        totalCount={kpiTotal}
        timezone={tz}
      />

      <VaultUploadCard
        fileInputRef={fileInputRef}
        uploadTitle={uploadTitle}
        uploadCategory={uploadCategory}
        autoExtract={autoExtract}
        dragActive={dragActive}
        uploading={uploading}
        uploadError={uploadError}
        uploadMessage={uploadMessage}
        onTitleChange={setUploadTitle}
        onCategoryChange={setUploadCategory}
        onAutoExtractChange={setAutoExtract}
        onDragStateChange={setDragActive}
        onFileSelected={(file) => void handleFileUpload(file)}
        onRetryLastFile={
          failedFile ? () => void handleFileUpload(failedFile) : undefined
        }
      />

      <Card padding="sm">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--color-text-subtle)]"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Search documents"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search documents..."
              className="pl-9"
            />
          </div>

          <Select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="">All Categories</option>
            {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by extraction status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Processing Statuses</option>
            <option value="pending_review">Review Required</option>
            <option value="queued">Queued</option>
            <option value="processing">Processing</option>
            <option value="confirmed">Confirmed</option>
            <option value="rejected">Rejected</option>
            <option value="failed">Failed</option>
            <option value="not_requested">Manual Only</option>
          </Select>
        </div>

        {hasActiveFilters && (
          <div className="mt-3 flex items-center justify-between border-t border-[var(--color-border-subtle)] pt-2.5">
            <span className="text-xs text-[var(--color-text-muted)]">
              Showing {documents.length} matching{" "}
              {documents.length === 1 ? "document" : "documents"}
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-accent-primary)] hover:text-[var(--color-accent-hover)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Clear filters
            </button>
          </div>
        )}
      </Card>

      {error && (
        <ErrorBanner message={error} onRetry={() => void fetchDocuments()} />
      )}

      {loading ? (
        <LoadingState label="Loading documents..." />
      ) : documents.length === 0 ? (
        <EmptyState
          title={
            hasActiveFilters
              ? "No matching documents"
              : "Your document vault is empty"
          }
          description={
            hasActiveFilters
              ? "No documents match your search or filters. Try clearing or adjusting them."
              : "Upload a bill, receipt, warranty, or insurance PDF above to keep it safe and extract key details."
          }
          action={
            hasActiveFilters ? (
              <Button type="button" variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                onClick={() => fileInputRef.current?.click()}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Upload Document
              </Button>
            )
          }
        />
      ) : (
        <ul className="space-y-3">
          {documents.map((doc) => (
            <VaultDocumentCard
              key={doc.id}
              doc={doc}
              prefs={prefs}
              timezone={tz}
              busy={busyId === doc.id}
              onDownload={(id) => void handleQuickDownload(id)}
              onDelete={(id) => void handleDelete(id)}
            />
          ))}
        </ul>
      )}
        </>
      )}
    </div>
  );
}
