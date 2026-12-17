"use client";

import { useEffect, type FormEvent } from "react";
import { X } from "lucide-react";

import { EVENT_CATEGORY_OPTIONS } from "@/components/calendar/calendarUtils";
import { Button } from "@/components/ui/Button";
import { FormField, Input, Select, Textarea } from "@/components/ui/Input";
import type { CalendarEvent, EventCategory } from "@/types/core";

export interface EventFormState {
  title: string;
  description: string;
  eventType: EventCategory;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  allDay: boolean;
  location: string;
  reminderMinutes: string;
}

export interface EventFieldErrors {
  title?: string;
  startDate?: string;
  endDate?: string;
  reminderMinutes?: string;
}

const REMINDER_PRESETS: Array<{ label: string; value: string }> = [
  { label: "None", value: "" },
  { label: "15m", value: "15" },
  { label: "1h", value: "60" },
  { label: "1d", value: "1440" },
];

interface EventModalProps {
  open: boolean;
  editingEvent: CalendarEvent | null;
  timezone: string;
  form: EventFormState;
  fieldErrors: EventFieldErrors;
  formError: string | null;
  saving: boolean;
  onChange: (updater: (prev: EventFormState) => EventFormState) => void;
  onClearFieldError: (field: keyof EventFieldErrors) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}

export function EventModal({
  open,
  editingEvent,
  timezone,
  form,
  fieldErrors,
  formError,
  saving,
  onChange,
  onClearFieldError,
  onClose,
  onSubmit,
}: EventModalProps) {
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
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[var(--radius-xl)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] p-5 shadow-[var(--shadow-md)] sm:p-6">
        <div className="flex items-center justify-between border-b border-[var(--color-border-subtle)] pb-4">
          <div>
            <h2
              id="event-modal-title"
              className="text-lg font-semibold text-[var(--color-text-primary)]"
            >
              {editingEvent ? "Edit Event" : "New Event"}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
              Times scheduled in {timezone}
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
            label="Event Title"
            htmlFor="ev-title"
            error={fieldErrors.title}
          >
            <Input
              id="ev-title"
              type="text"
              required
              maxLength={200}
              hasError={Boolean(fieldErrors.title)}
              value={form.title}
              onChange={(e) => {
                onClearFieldError("title");
                onChange((prev) => ({ ...prev, title: e.target.value }));
              }}
              placeholder="Doctor Appointment"
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Category" htmlFor="ev-type">
              <Select
                id="ev-type"
                value={form.eventType}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    eventType: e.target.value as EventCategory,
                  }))
                }
              >
                {EVENT_CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </FormField>

            <div className="flex items-end pb-0.5">
              <label
                htmlFor="ev-all-day"
                className="flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] px-3 text-sm text-[var(--color-text-primary)]"
              >
                <input
                  id="ev-all-day"
                  type="checkbox"
                  checked={form.allDay}
                  onChange={(e) =>
                    onChange((prev) => ({ ...prev, allDay: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-[var(--color-border-strong)] accent-[var(--color-accent-primary)]"
                />
                <span>All-day event</span>
              </label>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Start Date"
              htmlFor="ev-start-date"
              required
              error={fieldErrors.startDate}
            >
              <Input
                id="ev-start-date"
                type="date"
                required
                hasError={Boolean(fieldErrors.startDate)}
                value={form.startDate}
                onChange={(e) => {
                  onClearFieldError("startDate");
                  onChange((prev) => ({ ...prev, startDate: e.target.value }));
                }}
              />
            </FormField>

            {!form.allDay && (
              <FormField label={`Start Time (${timezone})`} htmlFor="ev-start-time">
                <Input
                  id="ev-start-time"
                  type="time"
                  value={form.startTime}
                  onChange={(e) =>
                    onChange((prev) => ({ ...prev, startTime: e.target.value }))
                  }
                />
              </FormField>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="End Date (optional)"
              htmlFor="ev-end-date"
              error={fieldErrors.endDate}
            >
              <Input
                id="ev-end-date"
                type="date"
                hasError={Boolean(fieldErrors.endDate)}
                value={form.endDate}
                onChange={(e) => {
                  onClearFieldError("endDate");
                  onChange((prev) => ({ ...prev, endDate: e.target.value }));
                }}
              />
            </FormField>

            {!form.allDay && (
              <FormField label={`End Time (${timezone})`} htmlFor="ev-end-time">
                <Input
                  id="ev-end-time"
                  type="time"
                  value={form.endTime}
                  onChange={(e) =>
                    onChange((prev) => ({ ...prev, endTime: e.target.value }))
                  }
                />
              </FormField>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Location (optional)" htmlFor="ev-location">
              <Input
                id="ev-location"
                type="text"
                maxLength={255}
                value={form.location}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, location: e.target.value }))
                }
                placeholder="Indiranagar Clinic"
              />
            </FormField>

            <div className="space-y-1.5">
              <FormField
                label="Notify Before (minutes)"
                htmlFor="ev-rem"
                error={fieldErrors.reminderMinutes}
              >
                <Input
                  id="ev-rem"
                  type="number"
                  min={0}
                  max={10080}
                  hasError={Boolean(fieldErrors.reminderMinutes)}
                  value={form.reminderMinutes}
                  onChange={(e) => {
                    onClearFieldError("reminderMinutes");
                    onChange((prev) => ({
                      ...prev,
                      reminderMinutes: e.target.value,
                    }));
                  }}
                />
              </FormField>
              <div className="flex flex-wrap gap-1.5">
                {REMINDER_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      onClearFieldError("reminderMinutes");
                      onChange((prev) => ({
                        ...prev,
                        reminderMinutes: preset.value,
                      }));
                    }}
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      form.reminderMinutes === preset.value
                        ? "border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)] text-[var(--color-accent-primary)]"
                        : "border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)] hover:border-[var(--color-border-strong)]"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <FormField label="Description (optional)" htmlFor="ev-desc">
            <Textarea
              id="ev-desc"
              rows={2}
              maxLength={5000}
              value={form.description}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, description: e.target.value }))
              }
              placeholder="Agenda, notes, or attendees"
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
                : editingEvent
                  ? "Save Changes"
                  : "Create Event"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
