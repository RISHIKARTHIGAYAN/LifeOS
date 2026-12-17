"use client";

import { useEffect, type FormEvent } from "react";
import { X } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { FormField, Input, Select, Textarea } from "@/components/ui/Input";
import type { Bill, BillingCycle } from "@/types/core";

export interface BillFormState {
  title: string;
  vendorName: string;
  category: string;
  amount: string;
  currencyCode: string;
  billingCycle: BillingCycle;
  dueDate: string;
  autoPay: boolean;
  notes: string;
}

export interface BillFieldErrors {
  title?: string;
  amount?: string;
  currencyCode?: string;
  dueDate?: string;
}

const STANDARD_CATEGORIES = [
  "utilities",
  "subscription",
  "rent",
  "telecom",
  "insurance",
  "other",
];

interface BillModalProps {
  open: boolean;
  editingBill: Bill | null;
  form: BillFormState;
  fieldErrors: BillFieldErrors;
  formError: string | null;
  saving: boolean;
  onChange: (updater: (prev: BillFormState) => BillFormState) => void;
  onClearFieldError: (field: keyof BillFieldErrors) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}

export function BillModal({
  open,
  editingBill,
  form,
  fieldErrors,
  formError,
  saving,
  onChange,
  onClearFieldError,
  onClose,
  onSubmit,
}: BillModalProps) {
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, saving, onClose]);

  if (!open) return null;

  const hasCustomCategory =
    form.category && !STANDARD_CATEGORIES.includes(form.category);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bill-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[var(--radius-xl)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] p-5 shadow-[var(--shadow-md)] sm:p-6">
        <div className="flex items-center justify-between border-b border-[var(--color-border-subtle)] pb-4">
          <div>
            <h2
              id="bill-modal-title"
              className="text-lg font-semibold text-[var(--color-text-primary)]"
            >
              {editingBill ? "Edit Bill" : "New Bill"}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
              Track due dates, billing frequency, and recurring payments.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-[var(--radius-md)] p-1.5 text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-muted)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form noValidate onSubmit={onSubmit} className="mt-5 space-y-4">
          <FormField
            label="Bill Title"
            htmlFor="bill-title"
            required
            error={fieldErrors.title}
          >
            <Input
              id="bill-title"
              type="text"
              required
              maxLength={200}
              hasError={Boolean(fieldErrors.title)}
              value={form.title}
              onChange={(e) => {
                onClearFieldError("title");
                onChange((prev) => ({ ...prev, title: e.target.value }));
              }}
              placeholder="BESCOM Electricity"
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Vendor (optional)" htmlFor="bill-vendor">
              <Input
                id="bill-vendor"
                type="text"
                maxLength={150}
                value={form.vendorName}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, vendorName: e.target.value }))
                }
                placeholder="BESCOM"
              />
            </FormField>

            <FormField label="Category" htmlFor="bill-category">
              <Select
                id="bill-category"
                value={form.category}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, category: e.target.value }))
                }
              >
                <option value="utilities">Utilities</option>
                <option value="subscription">Subscription</option>
                <option value="rent">Rent</option>
                <option value="telecom">Telecom</option>
                <option value="insurance">Insurance</option>
                <option value="other">Other</option>
                {hasCustomCategory && (
                  <option value={form.category}>{form.category}</option>
                )}
              </Select>
            </FormField>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <FormField
              label="Amount"
              htmlFor="bill-amount"
              required
              error={fieldErrors.amount}
              className="sm:col-span-2"
            >
              <Input
                id="bill-amount"
                type="text"
                inputMode="decimal"
                required
                hasError={Boolean(fieldErrors.amount)}
                value={form.amount}
                onChange={(e) => {
                  onClearFieldError("amount");
                  onChange((prev) => ({ ...prev, amount: e.target.value }));
                }}
                placeholder="999.00"
              />
            </FormField>

            <FormField
              label="Currency"
              htmlFor="bill-currency"
              required
              error={fieldErrors.currencyCode}
            >
              <Input
                id="bill-currency"
                type="text"
                maxLength={3}
                required
                hasError={Boolean(fieldErrors.currencyCode)}
                value={form.currencyCode}
                onChange={(e) => {
                  onClearFieldError("currencyCode");
                  onChange((prev) => ({
                    ...prev,
                    currencyCode: e.target.value.toUpperCase(),
                  }));
                }}
                placeholder="INR"
                className="uppercase"
              />
            </FormField>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Billing Frequency"
              htmlFor="bill-cycle"
              hint={
                form.billingCycle !== "one_time"
                  ? "Recording payment advances the next due date."
                  : undefined
              }
            >
              <Select
                id="bill-cycle"
                value={form.billingCycle}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    billingCycle: e.target.value as BillingCycle,
                  }))
                }
              >
                <option value="one_time">One-time</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
              </Select>
            </FormField>

            <FormField
              label="Due Date"
              htmlFor="bill-due-date"
              required
              error={fieldErrors.dueDate}
            >
              <Input
                id="bill-due-date"
                type="date"
                required
                hasError={Boolean(fieldErrors.dueDate)}
                value={form.dueDate}
                onChange={(e) => {
                  onClearFieldError("dueDate");
                  onChange((prev) => ({ ...prev, dueDate: e.target.value }));
                }}
              />
            </FormField>
          </div>

          <label
            htmlFor="bill-auto-pay"
            className="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] px-3 py-2.5 text-sm text-[var(--color-text-primary)]"
          >
            <input
              id="bill-auto-pay"
              type="checkbox"
              checked={form.autoPay}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, autoPay: e.target.checked }))
              }
              className="h-4 w-4 rounded border-[var(--color-border-strong)] accent-[var(--color-accent-primary)]"
            />
            <span>Auto-pay is enabled for this bill or subscription</span>
          </label>

          <FormField label="Notes (optional)" htmlFor="bill-notes">
            <Textarea
              id="bill-notes"
              rows={2}
              maxLength={5000}
              value={form.notes}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, notes: e.target.value }))
              }
              placeholder="Account number, plan details, or renewal notes"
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
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {saving
                ? "Saving..."
                : editingBill
                  ? "Save Changes"
                  : "Create Bill"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
