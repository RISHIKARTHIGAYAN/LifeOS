"use client";

import { useEffect, type FormEvent } from "react";
import { X } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { FormField, Input, Select, Textarea } from "@/components/ui/Input";
import type {
  Bill,
  Reminder,
  ReminderEntityType,
  ReminderRecurrence,
  Task,
} from "@/types/core";

export interface ReminderFormState {
  title: string;
  notes: string;
  remindDate: string;
  remindTime: string;
  recurrenceRule: ReminderRecurrence;
  entityType: ReminderEntityType;
  entityId: string;
}

export interface ReminderFieldErrors {
  title?: string;
  remindDate?: string;
  remindTime?: string;
}

interface ReminderModalProps {
  open: boolean;
  editingReminder: Reminder | null;
  timezone: string;
  tasks: Task[];
  bills: Bill[];
  form: ReminderFormState;
  fieldErrors: ReminderFieldErrors;
  formError: string | null;
  saving: boolean;
  onChange: (updater: (prev: ReminderFormState) => ReminderFormState) => void;
  onClearFieldError: (field: keyof ReminderFieldErrors) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}

export function ReminderModal({
  open,
  editingReminder,
  timezone,
  tasks,
  bills,
  form,
  fieldErrors,
  formError,
  saving,
  onChange,
  onClearFieldError,
  onClose,
  onSubmit,
}: ReminderModalProps) {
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reminder-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[var(--radius-xl)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] p-5 shadow-[var(--shadow-md)] sm:p-6">
        <div className="flex items-center justify-between border-b border-[var(--color-border-subtle)] pb-4">
          <div>
            <h2
              id="reminder-modal-title"
              className="text-lg font-semibold text-[var(--color-text-primary)]"
            >
              {editingReminder ? "Edit Reminder" : "New Reminder"}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
              Scheduled in {timezone}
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
            label="Title"
            htmlFor="rem-title"
            required
            error={fieldErrors.title}
          >
            <Input
              id="rem-title"
              type="text"
              required
              maxLength={200}
              hasError={Boolean(fieldErrors.title)}
              value={form.title}
              onChange={(e) => {
                onClearFieldError("title");
                onChange((prev) => ({ ...prev, title: e.target.value }));
              }}
              placeholder="Pay credit card statement"
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label={`Date (${timezone})`}
              htmlFor="rem-date"
              required
              error={fieldErrors.remindDate}
            >
              <Input
                id="rem-date"
                type="date"
                required
                hasError={Boolean(fieldErrors.remindDate)}
                value={form.remindDate}
                onChange={(e) => {
                  onClearFieldError("remindDate");
                  onChange((prev) => ({ ...prev, remindDate: e.target.value }));
                }}
              />
            </FormField>

            <FormField
              label={`Time (${timezone})`}
              htmlFor="rem-time"
              required
              error={fieldErrors.remindTime}
            >
              <Input
                id="rem-time"
                type="time"
                required
                hasError={Boolean(fieldErrors.remindTime)}
                value={form.remindTime}
                onChange={(e) => {
                  onClearFieldError("remindTime");
                  onChange((prev) => ({ ...prev, remindTime: e.target.value }));
                }}
              />
            </FormField>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Recurrence"
              htmlFor="rem-recurrence"
              hint={
                form.recurrenceRule !== "none"
                  ? "Completing advances to the next occurrence."
                  : undefined
              }
            >
              <Select
                id="rem-recurrence"
                value={form.recurrenceRule}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    recurrenceRule: e.target.value as ReminderRecurrence,
                  }))
                }
              >
                <option value="none">One-time</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </Select>
            </FormField>

            <FormField label="Link to" htmlFor="rem-link-type">
              <Select
                id="rem-link-type"
                value={form.entityType}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    entityType: e.target.value as ReminderEntityType,
                    entityId: "",
                  }))
                }
              >
                <option value="custom">Standalone</option>
                <option value="task">Task</option>
                <option value="bill">Bill</option>
                {form.entityType === "document" && (
                  <option value="document">Document</option>
                )}
                {form.entityType === "event" && (
                  <option value="event">Event</option>
                )}
              </Select>
            </FormField>
          </div>

          {form.entityType === "task" && (
            <FormField
              label="Select Task"
              htmlFor="rem-task-id"
              hint={
                tasks.length === 0
                  ? "No tasks available yet. You can still save this reminder."
                  : undefined
              }
            >
              <Select
                id="rem-task-id"
                value={form.entityId}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, entityId: e.target.value }))
                }
              >
                <option value="">— Select task —</option>
                {tasks.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.title}
                  </option>
                ))}
              </Select>
            </FormField>
          )}

          {form.entityType === "bill" && (
            <FormField
              label="Select Bill"
              htmlFor="rem-bill-id"
              hint={
                bills.length === 0
                  ? "No bills available yet. You can still save this reminder."
                  : undefined
              }
            >
              <Select
                id="rem-bill-id"
                value={form.entityId}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, entityId: e.target.value }))
                }
              >
                <option value="">— Select bill —</option>
                {bills.map((bill) => (
                  <option key={bill.id} value={bill.id}>
                    {bill.title}
                  </option>
                ))}
              </Select>
            </FormField>
          )}

          <FormField label="Notes (optional)" htmlFor="rem-notes">
            <Textarea
              id="rem-notes"
              rows={2}
              maxLength={2000}
              value={form.notes}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, notes: e.target.value }))
              }
              placeholder="Optional context or follow-up details"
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
                : editingReminder
                  ? "Save Changes"
                  : "Create Reminder"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
