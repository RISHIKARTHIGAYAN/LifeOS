"use client";

import type { DragEvent, RefObject } from "react";
import { Lock, Sparkles, UploadCloud } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormField, Input, Select } from "@/components/ui/Input";
import { ErrorBanner } from "@/components/ui/StateBlocks";
import { CATEGORY_LABELS } from "@/components/vault/vaultConstants";
import type { DocumentCategory } from "@/types/core";

interface VaultUploadCardProps {
  fileInputRef: RefObject<HTMLInputElement | null>;
  uploadTitle: string;
  uploadCategory: DocumentCategory;
  autoExtract: boolean;
  dragActive: boolean;
  uploading: boolean;
  uploadError: string | null;
  uploadMessage: string | null;
  onTitleChange: (value: string) => void;
  onCategoryChange: (value: DocumentCategory) => void;
  onAutoExtractChange: (checked: boolean) => void;
  onDragStateChange: (active: boolean) => void;
  onFileSelected: (file: File) => void;
  onRetryLastFile?: () => void;
}

export function VaultUploadCard({
  fileInputRef,
  uploadTitle,
  uploadCategory,
  autoExtract,
  dragActive,
  uploading,
  uploadError,
  uploadMessage,
  onTitleChange,
  onCategoryChange,
  onAutoExtractChange,
  onDragStateChange,
  onFileSelected,
  onRetryLastFile,
}: VaultUploadCardProps) {
  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    onDragStateChange(false);
    if (uploading) return;
    const file = event.dataTransfer.files?.[0];
    if (file) {
      onFileSelected(file);
    }
  }

  return (
    <Card padding="lg" aria-labelledby="vault-upload-heading">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
        <div>
          <h2
            id="vault-upload-heading"
            className="text-base font-semibold text-[var(--color-text-primary)]"
          >
            Add a Document
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
            Files are stored privately and never create records without your review.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--color-text-secondary)]">
          <Lock className="h-3 w-3 text-[var(--color-success-solid)]" aria-hidden="true" />
          Private Vault
        </span>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <FormField label="Title (optional)" htmlFor="upload-title">
          <Input
            id="upload-title"
            type="text"
            maxLength={200}
            value={uploadTitle}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="e.g., BESCOM Dec Bill"
          />
        </FormField>

        <FormField label="Category" htmlFor="upload-category">
          <Select
            id="upload-category"
            value={uploadCategory}
            onChange={(e) => onCategoryChange(e.target.value as DocumentCategory)}
          >
            {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>

        <div className="flex items-end pb-1">
          <label
            htmlFor="upload-auto-extract"
            className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] px-3 text-xs font-medium text-[var(--color-text-primary)]"
          >
            <input
              id="upload-auto-extract"
              type="checkbox"
              checked={autoExtract}
              onChange={(e) => onAutoExtractChange(e.target.checked)}
              className="h-4 w-4 rounded border-[var(--color-border-strong)] accent-[var(--color-accent-primary)]"
            />
            <Sparkles
              className="h-3.5 w-3.5 shrink-0 text-[var(--color-warning-solid)]"
              aria-hidden="true"
            />
            <span>Run AI extraction for review</span>
          </label>
        </div>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          onDragStateChange(true);
        }}
        onDragLeave={() => onDragStateChange(false)}
        onDrop={handleDrop}
        aria-busy={uploading || undefined}
        className={`flex flex-col items-center justify-center rounded-[var(--radius-xl)] border-2 border-dashed px-6 py-8 text-center transition-colors duration-[var(--duration-fast)] ${
          dragActive
            ? "border-[var(--color-accent-primary)] bg-[var(--color-accent-subtle)]/40"
            : "border-[var(--color-border-strong)] bg-[var(--color-bg-subtle)]/70"
        }`}
      >
        <span
          aria-hidden="true"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] text-[var(--color-accent-primary)] shadow-[var(--shadow-xs)]"
        >
          <UploadCloud className="h-5 w-5" />
        </span>

        <p className="mt-3 text-sm font-medium text-[var(--color-text-primary)]">
          {uploading
            ? "Uploading document securely..."
            : "Drag and drop a PDF or image here, or browse"}
        </p>
        <p className="mt-1 text-xs text-[var(--color-text-muted)]">
          PDF, JPEG, PNG, or WebP up to 10 MB · Stored privately
        </p>

        <input
          ref={fileInputRef}
          type="file"
          aria-label="Upload document file"
          accept=".pdf,image/jpeg,image/png,image/webp"
          disabled={uploading}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onFileSelected(file);
          }}
          className="hidden"
        />

        <Button
          type="button"
          variant="primary"
          size="sm"
          loading={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="mt-4"
        >
          {uploading ? "Uploading..." : "Select File"}
        </Button>
      </div>

      {uploadError && (
        <div className="mt-4">
          <ErrorBanner message={uploadError} onRetry={onRetryLastFile} />
        </div>
      )}

      {uploadMessage && (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 rounded-[var(--radius-lg)] border border-[var(--color-success-border)] bg-[var(--color-success-bg)] px-4 py-3 text-xs font-medium text-[var(--color-success-text)]"
        >
          {uploadMessage}
        </div>
      )}
    </Card>
  );
}
