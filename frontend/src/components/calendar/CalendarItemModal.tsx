"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Calendar as CalendarIcon,
  MapPin,
  Pencil,
  Trash2,
  X,
} from "lucide-react";

import { ITEM_TYPE_META } from "@/components/calendar/calendarUtils";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StateBlocks";
import { formatDateTimeInTz } from "@/lib/format";
import type { UserPreferences } from "@/types/auth";
import type { CalendarFeedItem } from "@/types/core";

interface CalendarItemModalProps {
  item: CalendarFeedItem | null;
  prefs?: Pick<UserPreferences, "timezone" | "locale">;
  deleting?: boolean;
  onClose: () => void;
  onEditEvent: (eventId: string) => void;
  onDeleteEvent: (eventId: string) => void;
}

export function CalendarItemModal({
  item,
  prefs,
  deleting = false,
  onClose,
  onEditEvent,
  onDeleteEvent,
}: CalendarItemModalProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
  }, [item?.id]);

  useEffect(() => {
    if (!item) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !deleting) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [item, deleting, onClose]);

  if (!item) return null;

  const typeMeta = ITEM_TYPE_META[item.item_type];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="calendar-detail-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-[var(--radius-xl)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] p-5 shadow-[var(--shadow-md)] sm:p-6">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--color-border-subtle)] pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${typeMeta.badgeClass}`}
              >
                {item.item_type}
              </span>
              {item.all_day && (
                <span className="inline-flex rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-text-secondary)]">
                  All day
                </span>
              )}
              <StatusBadge status={item.status} />
            </div>
            <h2
              id="calendar-detail-title"
              className="mt-2.5 text-lg font-semibold text-[var(--color-text-primary)]"
            >
              {item.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="rounded-[var(--radius-md)] p-1.5 text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-muted)] hover:text-[var(--color-text-primary)]"
            aria-label="Close detail"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-2.5 text-sm text-[var(--color-text-secondary)]">
          <p className="flex items-center gap-2">
            <CalendarIcon
              className="h-4 w-4 shrink-0 text-[var(--color-text-muted)]"
              aria-hidden="true"
            />
            <span>
              {formatDateTimeInTz(item.starts_at, prefs, !item.all_day)}
              {item.ends_at && !item.all_day
                ? ` – ${formatDateTimeInTz(item.ends_at, prefs, true)}`
                : ""}
            </span>
          </p>
          {item.description && (
            <p className="flex items-start gap-2">
              <MapPin
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-text-muted)]"
                aria-hidden="true"
              />
              <span>{item.description}</span>
            </p>
          )}
        </div>

        {confirmDelete ? (
          <div className="mt-5 rounded-[var(--radius-lg)] border border-[var(--color-error-border)] bg-[var(--color-error-bg)] p-3.5">
            <p className="text-xs font-medium text-[var(--color-error-text)]">
              Delete this event? This action cannot be undone.
            </p>
            <div className="mt-3 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={deleting}
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                loading={deleting}
                onClick={() => onDeleteEvent(item.resource_id)}
              >
                Confirm Delete
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-[var(--color-border-subtle)] pt-4">
            {item.item_type === "event" ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onEditEvent(item.resource_id)}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmDelete(true)}
                  className="border-[var(--color-error-border)] text-[var(--color-error-text)] hover:bg-[var(--color-error-bg)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete
                </Button>
              </>
            ) : (
              <Link
                href={item.action_url}
                className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--color-accent-primary)] px-3.5 text-xs font-medium text-[var(--color-text-on-accent)] transition-colors hover:bg-[var(--color-accent-hover)]"
              >
                <span>Open Source</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
