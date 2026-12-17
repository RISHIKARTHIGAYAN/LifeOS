import {
  AlarmClock,
  AlertCircle,
  BellOff,
  CalendarClock,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  Link2,
  Pencil,
  Receipt,
  Repeat,
  Trash2,
} from "lucide-react";

import { StatusBadge } from "@/components/ui/StateBlocks";
import { formatDateTimeInTz } from "@/lib/format";
import type { UserPreferences } from "@/types/auth";
import type { Reminder } from "@/types/core";

export function getLinkedEntityLabel(
  reminder: Reminder,
  taskTitleById: Map<string, string>,
  billTitleById: Map<string, string>,
): string {
  if (reminder.entity_type === "custom") return "";
  if (reminder.entity_type === "task") {
    const title = reminder.entity_id
      ? taskTitleById.get(reminder.entity_id)
      : undefined;
    return title ? `Task: ${title}` : "Linked to task";
  }
  if (reminder.entity_type === "bill") {
    const title = reminder.entity_id
      ? billTitleById.get(reminder.entity_id)
      : undefined;
    return title ? `Bill: ${title}` : "Linked to bill";
  }
  return `Linked to ${reminder.entity_type}`;
}

interface ReminderCardProps {
  reminder: Reminder;
  prefs?: Pick<UserPreferences, "timezone" | "locale">;
  taskTitleById: Map<string, string>;
  billTitleById: Map<string, string>;
  busy?: boolean;
  onSnooze: (id: string, minutes: number) => void;
  onComplete: (id: string) => void;
  onDismiss: (id: string) => void;
  onEdit: (rem: Reminder) => void;
  onDelete: (id: string) => void;
}

function ReminderStatusIcon({ reminder }: { reminder: Reminder }) {
  if (reminder.is_overdue) {
    return (
      <span
        aria-hidden="true"
        className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--color-error-border)] bg-[var(--color-error-bg)] text-[var(--color-error-solid)]"
      >
        <AlarmClock className="h-4 w-4" />
      </span>
    );
  }
  if (reminder.status === "completed") {
    return (
      <span
        aria-hidden="true"
        className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--color-success-border)] bg-[var(--color-success-bg)] text-[var(--color-success-solid)]"
      >
        <CheckCircle2 className="h-4 w-4" />
      </span>
    );
  }
  if (reminder.status === "dismissed") {
    return (
      <span
        aria-hidden="true"
        className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--color-border-default)] bg-[var(--color-bg-muted)] text-[var(--color-text-muted)]"
      >
        <BellOff className="h-4 w-4" />
      </span>
    );
  }
  if (reminder.status === "snoozed") {
    return (
      <span
        aria-hidden="true"
        className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)] text-[var(--color-accent-primary)]"
      >
        <Clock className="h-4 w-4" />
      </span>
    );
  }
  if (reminder.status === "failed") {
    return (
      <span
        aria-hidden="true"
        className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--color-error-border)] bg-[var(--color-error-bg)] text-[var(--color-error-solid)]"
      >
        <AlertCircle className="h-4 w-4" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] text-[var(--color-info-solid)]"
    >
      <AlarmClock className="h-4 w-4" />
    </span>
  );
}

function LinkedEntityBadge({
  reminder,
  label,
}: {
  reminder: Reminder;
  label: string;
}) {
  if (!label) return null;

  const Icon =
    reminder.entity_type === "task"
      ? CheckSquare
      : reminder.entity_type === "bill"
        ? Receipt
        : Link2;

  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-text-secondary)]">
      <Icon
        className="h-3 w-3 shrink-0 text-[var(--color-accent-primary)]"
        aria-hidden="true"
      />
      <span className="truncate">{label}</span>
    </span>
  );
}

export function ReminderCard({
  reminder,
  prefs,
  taskTitleById,
  billTitleById,
  busy = false,
  onSnooze,
  onComplete,
  onDismiss,
  onEdit,
  onDelete,
}: ReminderCardProps) {
  const isTerminal =
    reminder.status === "completed" || reminder.status === "dismissed";
  const isOverdue = reminder.is_overdue && !isTerminal;
  const linkedLabel = getLinkedEntityLabel(
    reminder,
    taskTitleById,
    billTitleById,
  );
  const formattedTime = formatDateTimeInTz(reminder.effective_at, prefs);

  return (
    <li
      className={`flex flex-col gap-3.5 rounded-[var(--radius-xl)] border px-4 py-4 shadow-[var(--shadow-xs)] transition-colors duration-[var(--duration-fast)] sm:px-5 lg:flex-row lg:items-center lg:justify-between lg:gap-4 ${
        isOverdue
          ? "border-[var(--color-error-border)] bg-[var(--color-error-bg)]/35 hover:border-[var(--color-error-solid)]/40"
          : "border-[var(--color-border-default)] bg-[var(--color-bg-surface)] hover:border-[var(--color-border-strong)]"
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3.5">
        <ReminderStatusIcon reminder={reminder} />

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3
              className={`text-sm font-semibold ${
                isTerminal
                  ? "text-[var(--color-text-secondary)]"
                  : "text-[var(--color-text-primary)]"
              }`}
            >
              {reminder.title}
            </h3>
            <StatusBadge status={reminder.status} />
            {isOverdue && (
              <span className="inline-flex items-center rounded-full border border-[var(--color-error-border)] bg-[var(--color-error-bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-error-text)]">
                Overdue
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 font-medium ${
                isOverdue
                  ? "text-[var(--color-error-text)]"
                  : reminder.status === "snoozed"
                    ? "text-[var(--color-accent-primary)]"
                    : "text-[var(--color-text-primary)]"
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {isOverdue
                ? `Past due · ${formattedTime}`
                : reminder.status === "snoozed"
                  ? `Snoozed until ${formattedTime}`
                  : formattedTime}
            </span>

            {reminder.recurrence_rule !== "none" && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)] px-2.5 py-0.5 text-xs font-medium capitalize text-[var(--color-accent-primary)]">
                <Repeat className="h-3 w-3" aria-hidden="true" />
                {reminder.recurrence_rule}
              </span>
            )}

            <LinkedEntityBadge reminder={reminder} label={linkedLabel} />
          </div>

          {reminder.notes && (
            <p className="text-xs leading-relaxed text-[var(--color-text-muted)]">
              {reminder.notes}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--color-border-subtle)] pt-3 lg:shrink-0 lg:border-t-0 lg:pt-0">
        {!isTerminal && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => onSnooze(reminder.id, 60)}
              aria-label={`Snooze 1h: ${reminder.title}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-2.5 text-xs font-medium text-[var(--color-text-primary)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-subtle)] disabled:opacity-50"
            >
              <Clock className="h-3.5 w-3.5 text-[var(--color-text-muted)]" aria-hidden="true" />
              Snooze 1h
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onSnooze(reminder.id, 1440)}
              aria-label={`Snooze 1 day: ${reminder.title}`}
              title="Snooze 1 day"
              className="inline-flex h-8 items-center rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-2.5 text-xs font-medium text-[var(--color-text-secondary)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-subtle)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
            >
              +1d
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onComplete(reminder.id)}
              aria-label={`Complete ${reminder.title}`}
              className="inline-flex h-8 items-center gap-1 rounded-[var(--radius-md)] bg-[var(--color-success-solid)] px-2.5 text-xs font-medium text-[var(--color-text-on-accent)] shadow-[var(--shadow-xs)] transition-colors duration-[var(--duration-fast)] hover:bg-teal-700 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Done
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onDismiss(reminder.id)}
              aria-label={`Dismiss ${reminder.title}`}
              className="inline-flex h-8 items-center gap-1 rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-2.5 text-xs font-medium text-[var(--color-text-secondary)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-subtle)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
            >
              <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
              Dismiss
            </button>
          </>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => onEdit(reminder)}
          aria-label={`Edit ${reminder.title}`}
          title="Edit reminder"
          className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--color-bg-muted)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => onDelete(reminder.id)}
          aria-label={`Delete ${reminder.title}`}
          title="Delete reminder"
          className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--color-error-bg)] hover:text-[var(--color-error-solid)] disabled:opacity-50"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}
