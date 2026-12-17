import Link from "next/link";
import {
  AlarmClock,
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Calendar,
  Check,
  CheckSquare,
  FileText,
  Receipt,
  Trash2,
} from "lucide-react";

import { formatDateTimeInTz } from "@/lib/format";
import type { UserPreferences } from "@/types/auth";
import type { NotificationItem } from "@/types/core";

interface NotificationMeta {
  label: string;
  badgeClass: string;
  iconBoxClass: string;
  Icon: typeof Bell;
}

export function getNotificationMeta(notification: NotificationItem): NotificationMeta {
  if (notification.notification_type === "bill_overdue") {
    return {
      label: "Overdue bill",
      badgeClass:
        "border-[var(--color-error-border)] bg-[var(--color-error-bg)] text-[var(--color-error-text)]",
      iconBoxClass:
        "border-[var(--color-error-border)] bg-[var(--color-error-bg)] text-[var(--color-error-solid)]",
      Icon: AlertTriangle,
    };
  }
  if (
    notification.notification_type === "bill_due" ||
    notification.resource_type === "bill"
  ) {
    return {
      label: "Bill",
      badgeClass:
        "border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] text-[var(--color-warning-text)]",
      iconBoxClass:
        "border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] text-[var(--color-warning-solid)]",
      Icon: Receipt,
    };
  }
  if (
    notification.notification_type === "task_due" ||
    notification.resource_type === "task"
  ) {
    return {
      label: "Task",
      badgeClass:
        "border-[var(--color-info-border)] bg-[var(--color-info-bg)] text-[var(--color-info-text)]",
      iconBoxClass:
        "border-[var(--color-info-border)] bg-[var(--color-info-bg)] text-[var(--color-info-solid)]",
      Icon: CheckSquare,
    };
  }
  if (
    notification.notification_type === "reminder_due" ||
    notification.resource_type === "reminder"
  ) {
    return {
      label: "Reminder",
      badgeClass:
        "border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)] text-[var(--color-accent-primary)]",
      iconBoxClass:
        "border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)] text-[var(--color-accent-primary)]",
      Icon: AlarmClock,
    };
  }
  if (
    notification.notification_type === "event_upcoming" ||
    notification.resource_type === "event"
  ) {
    return {
      label: "Event",
      badgeClass:
        "border-[var(--color-info-border)] bg-[var(--color-info-bg)] text-[var(--color-info-text)]",
      iconBoxClass:
        "border-[var(--color-info-border)] bg-[var(--color-info-bg)] text-[var(--color-info-solid)]",
      Icon: Calendar,
    };
  }
  if (
    notification.notification_type === "document_expiry" ||
    notification.resource_type === "document"
  ) {
    return {
      label: "Document",
      badgeClass:
        "border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] text-[var(--color-warning-text)]",
      iconBoxClass:
        "border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] text-[var(--color-warning-solid)]",
      Icon: FileText,
    };
  }

  const fallbackLabel = notification.resource_type
    ? notification.resource_type.replace(/_/g, " ")
    : "Notification";
  return {
    label: fallbackLabel,
    badgeClass:
      "border-[var(--color-border-default)] bg-[var(--color-bg-muted)] text-[var(--color-text-secondary)]",
    iconBoxClass:
      "border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)]",
    Icon: Bell,
  };
}

interface NotificationCardProps {
  notification: NotificationItem;
  prefs?: Pick<UserPreferences, "timezone" | "locale">;
  busy?: boolean;
  onMarkRead: (id: string) => void;
  onDismiss: (id: string) => void;
}

export function NotificationCard({
  notification,
  prefs,
  busy = false,
  onMarkRead,
  onDismiss,
}: NotificationCardProps) {
  const isUnread = notification.status === "unread";
  const { label, badgeClass, iconBoxClass, Icon } =
    getNotificationMeta(notification);

  return (
    <li
      data-status={notification.status}
      className={`flex flex-col gap-3.5 rounded-[var(--radius-xl)] border p-4 shadow-[var(--shadow-xs)] transition-colors duration-[var(--duration-fast)] sm:p-5 lg:flex-row lg:items-start lg:justify-between lg:gap-4 ${
        isUnread
          ? "border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)]/35 hover:border-[var(--color-accent-primary)]/40"
          : "border-[var(--color-border-default)] bg-[var(--color-bg-surface)] hover:border-[var(--color-border-strong)]"
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3.5">
        <span
          aria-hidden="true"
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-lg)] border ${iconBoxClass}`}
        >
          <Icon className="h-4 w-4" />
        </span>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {isUnread && (
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full bg-[var(--color-accent-primary)]"
              />
            )}
            <h3
              className={`text-sm ${
                isUnread
                  ? "font-semibold text-[var(--color-text-primary)]"
                  : "font-medium text-[var(--color-text-secondary)]"
              }`}
            >
              {notification.title}
            </h3>
            {isUnread ? (
              <span className="inline-flex items-center rounded-full bg-[var(--color-accent-primary)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-text-on-accent)]">
                Unread
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-text-muted)]">
                Read
              </span>
            )}
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${badgeClass}`}
            >
              {label}
            </span>
          </div>

          <p
            className={`text-sm leading-relaxed ${
              isUnread
                ? "text-[var(--color-text-secondary)]"
                : "text-[var(--color-text-muted)]"
            }`}
          >
            {notification.body}
          </p>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--color-text-muted)]">
            <time dateTime={notification.created_at}>
              {formatDateTimeInTz(notification.created_at, prefs)}
            </time>
            <span aria-hidden="true">·</span>
            <span>Email: {notification.email_status}</span>
            <span aria-hidden="true">·</span>
            <span>Push: {notification.push_status}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--color-border-subtle)] pt-3 lg:shrink-0 lg:border-t-0 lg:pt-0">
        {notification.action_url && (
          <Link
            href={notification.action_url}
            aria-label={`View ${notification.title}`}
            className="inline-flex h-8 items-center gap-1 rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-2.5 text-xs font-medium text-[var(--color-text-primary)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-subtle)]"
          >
            <span>View</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-[var(--color-accent-primary)]" aria-hidden="true" />
          </Link>
        )}

        {isUnread && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onMarkRead(notification.id)}
            aria-label={`Mark ${notification.title} read`}
            className="inline-flex h-8 items-center gap-1 rounded-[var(--radius-md)] border border-[var(--color-accent-border)] bg-[var(--color-bg-surface)] px-2.5 text-xs font-medium text-[var(--color-accent-primary)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--color-accent-subtle)] disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Read</span>
          </button>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => onDismiss(notification.id)}
          aria-label={`Dismiss ${notification.title}`}
          title="Dismiss notification"
          className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--color-error-bg)] hover:text-[var(--color-error-solid)] disabled:opacity-50"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}
