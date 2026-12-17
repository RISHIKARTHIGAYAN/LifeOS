"use client";

import { useEffect, type FormEvent } from "react";
import { X } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { FormField, Input } from "@/components/ui/Input";
import { formatDateOnly, formatMoney } from "@/lib/format";
import type { UserPreferences } from "@/types/auth";
import type { Bill } from "@/types/core";

const PAYMENT_METHOD_PRESETS = ["UPI", "Card", "NetBanking", "Bank Transfer"];

interface RecordPaymentModalProps {
  bill: Bill | null;
  prefs?: Pick<UserPreferences, "date_format">;
  locale: string;
  amount: string;
  paidDate: string;
  method: string;
  referenceNote: string;
  amountError?: string;
  formError: string | null;
  paying: boolean;
  onAmountChange: (value: string) => void;
  onPaidDateChange: (value: string) => void;
  onMethodChange: (value: string) => void;
  onReferenceNoteChange: (value: string) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}

export function RecordPaymentModal({
  bill,
  prefs,
  locale,
  amount,
  paidDate,
  method,
  referenceNote,
  amountError,
  formError,
  paying,
  onAmountChange,
  onPaidDateChange,
  onMethodChange,
  onReferenceNoteChange,
  onClose,
  onSubmit,
}: RecordPaymentModalProps) {
  useEffect(() => {
    if (!bill) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !paying) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [bill, paying, onClose]);

  if (!bill) return null;

  const dueDateDisplay = formatDateOnly(
    bill.effective_due_date ?? bill.due_date,
    prefs,
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pay-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-[var(--radius-xl)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] p-5 shadow-[var(--shadow-md)] sm:p-6">
        <div className="flex items-center justify-between border-b border-[var(--color-border-subtle)] pb-4">
          <div className="min-w-0 pr-2">
            <h2
              id="pay-modal-title"
              className="truncate text-lg font-semibold text-[var(--color-text-primary)]"
            >
              Record Payment — {bill.title}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
              Scheduled {formatMoney(bill.amount, bill.currency_code, locale)} · Due{" "}
              {dueDateDisplay}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={paying}
            className="rounded-[var(--radius-md)] p-1.5 text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-muted)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
            aria-label="Close payment modal"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form noValidate onSubmit={onSubmit} className="mt-5 space-y-4">
          <FormField
            label={`Amount Paid (${bill.currency_code})`}
            htmlFor="pay-amount"
            required
            error={amountError}
          >
            <Input
              id="pay-amount"
              type="text"
              inputMode="decimal"
              required
              hasError={Boolean(amountError)}
              value={amount}
              onChange={(e) => onAmountChange(e.target.value)}
            />
          </FormField>

          <FormField
            label="Payment Date (optional)"
            htmlFor="pay-date"
            hint="Leave blank to record as paid right now."
          >
            <Input
              id="pay-date"
              type="date"
              value={paidDate}
              onChange={(e) => onPaidDateChange(e.target.value)}
            />
          </FormField>

          <div className="space-y-2">
            <FormField label="Payment Method" htmlFor="pay-method">
              <Input
                id="pay-method"
                type="text"
                maxLength={50}
                value={method}
                onChange={(e) => onMethodChange(e.target.value)}
                placeholder="UPI, Card, NetBanking"
              />
            </FormField>
            <div className="flex flex-wrap gap-1.5">
              {PAYMENT_METHOD_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onMethodChange(preset)}
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${
                    method === preset
                      ? "border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)] text-[var(--color-accent-primary)]"
                      : "border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)] hover:border-[var(--color-border-strong)]"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <FormField label="Reference Note (optional)" htmlFor="pay-ref">
            <Input
              id="pay-ref"
              type="text"
              maxLength={255}
              value={referenceNote}
              onChange={(e) => onReferenceNoteChange(e.target.value)}
              placeholder="Transaction ref #"
            />
          </FormField>

          {formError && (
            <p
              role="alert"
              className="rounded-[var(--radius-md)] border border-[var(--color-error-border)] bg-[var(--color-error-bg)] px-3 py-2 text-xs text-[var(--color-error-text)]"
            >
              {formError}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 border-t border-[var(--color-border-subtle)] pt-4 sm:flex-row sm:justify-end sm:gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={paying}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={paying}
              className="bg-[var(--color-success-solid)] hover:bg-teal-700 active:bg-teal-800"
            >
              {paying ? "Recording..." : "Confirm Payment"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
