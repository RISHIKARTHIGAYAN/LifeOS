"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, X } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { FormField, Input } from "@/components/ui/Input";

interface AccountDangerSectionProps {
  deletingAccount: boolean;
  onDeleteAccount: (
    confirmation: string,
    currentPassword: string,
  ) => Promise<string | null>;
}

export function AccountDangerSection({
  deletingAccount,
  onDeleteAccount,
}: AccountDangerSectionProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    if (!modalOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !deletingAccount) {
        setModalOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [modalOpen, deletingAccount]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (deletingAccount) return;
    setModalError(null);

    if (!deletePassword) {
      setModalError("Enter your current password to confirm permanent deletion.");
      return;
    }
    if (deleteConfirmText.trim() !== "DELETE MY ACCOUNT") {
      setModalError('Type "DELETE MY ACCOUNT" to confirm permanent deletion.');
      return;
    }

    const errMessage = await onDeleteAccount(
      deleteConfirmText.trim(),
      deletePassword,
    );
    if (errMessage) {
      setModalError(errMessage);
    }
  }

  return (
    <section
      id="settings-account"
      aria-labelledby="danger-zone-heading"
      className="rounded-[var(--radius-xl)] border border-[var(--color-error-border)] bg-[var(--color-error-bg)]/45 p-5 shadow-[var(--shadow-xs)] sm:p-6"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <AlertTriangle
              className="h-4 w-4 text-[var(--color-error-solid)]"
              aria-hidden="true"
            />
            <h2
              id="danger-zone-heading"
              className="text-base font-semibold text-[var(--color-error-text)]"
            >
              Danger Zone
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[var(--color-error-text)]/90">
            Permanently delete your LifeOS account, uploaded documents, exports, and all
            personal records. Storage is purged first, audit logs are anonymized, and this
            action cannot be undone.
          </p>
        </div>

        <Button
          type="button"
          variant="danger"
          size="sm"
          onClick={() => {
            setDeleteConfirmText("");
            setDeletePassword("");
            setModalError(null);
            setModalOpen(true);
          }}
          className="w-full shrink-0 sm:w-auto"
        >
          Delete Account
        </Button>
      </div>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-[var(--radius-xl)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] p-5 shadow-[var(--shadow-md)] sm:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--color-border-subtle)] pb-4">
              <div className="flex items-center gap-2 text-[var(--color-error-text)]">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                <h2 id="delete-account-title" className="text-lg font-semibold">
                  Confirm Account Deletion
                </h2>
              </div>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setModalOpen(false)}
                className="rounded-[var(--radius-md)] p-1 text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-muted)] hover:text-[var(--color-text-primary)]"
                aria-label="Close deletion modal"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-4 text-sm text-[var(--color-text-secondary)]">
              All your tasks, bills, payment records, reminders, events, notifications, and
              private documents will be permanently erased. Type{" "}
              <strong className="text-[var(--color-text-primary)]">
                DELETE MY ACCOUNT
              </strong>{" "}
              below to confirm.
            </p>

            <form noValidate onSubmit={handleSubmit} className="mt-4 space-y-4">
              <FormField label="Current Password" htmlFor="del-account-pw">
                <Input
                  id="del-account-pw"
                  type="password"
                  aria-label="Account password"
                  required
                  value={deletePassword}
                  onChange={(e) => {
                    setModalError(null);
                    setDeletePassword(e.target.value);
                  }}
                  placeholder="Enter your current password"
                  autoComplete="current-password"
                />
              </FormField>

              <FormField
                label="Confirmation Phrase"
                htmlFor="del-account-phrase"
              >
                <Input
                  id="del-account-phrase"
                  type="text"
                  aria-label="Confirmation phrase"
                  value={deleteConfirmText}
                  onChange={(e) => {
                    setModalError(null);
                    setDeleteConfirmText(e.target.value);
                  }}
                  placeholder="DELETE MY ACCOUNT"
                />
              </FormField>

              {modalError && (
                <p
                  role="alert"
                  className="rounded-[var(--radius-md)] border border-[var(--color-error-border)] bg-[var(--color-error-bg)] px-3 py-2 text-xs text-[var(--color-error-text)]"
                >
                  {modalError}
                </p>
              )}

              <div className="flex flex-col-reverse gap-2 border-t border-[var(--color-border-subtle)] pt-4 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  disabled={deletingAccount}
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="danger"
                  loading={deletingAccount}
                >
                  {deletingAccount ? "Deleting..." : "Permanently Delete"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
