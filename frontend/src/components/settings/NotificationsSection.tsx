"use client";

import { useEffect, useState, type FormEvent } from "react";
import { BellRing, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { FormField, Input } from "@/components/ui/Input";
import type { UserPreferences } from "@/types/auth";
import type { PushSubscriptionItem, VapidPublicKeyResponse } from "@/types/core";

type BrowserPushPermissionState =
  | "granted"
  | "denied"
  | "default"
  | "unsupported";

function getBrowserPushPermission(): BrowserPushPermissionState {
  if (
    typeof window === "undefined" ||
    !("Notification" in window) ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window)
  ) {
    return "unsupported";
  }
  return window.Notification.permission;
}

interface NotificationsSectionProps {
  prefs: UserPreferences;
  savedPrefs: UserPreferences;
  subs: PushSubscriptionItem[];
  vapid: VapidPublicKeyResponse;
  saving: boolean;
  pushBusy: boolean;
  onChange: (updater: (prev: UserPreferences) => UserPreferences) => void;
  onResetNotifications: () => void;
  onSave: () => Promise<void>;
  onEnableBrowserPush: () => Promise<void>;
  onRemoveSub: (id: string) => Promise<void>;
}

export function NotificationsSection({
  prefs,
  savedPrefs,
  subs,
  vapid,
  saving,
  pushBusy,
  onChange,
  onResetNotifications,
  onSave,
  onEnableBrowserPush,
  onRemoveSub,
}: NotificationsSectionProps) {
  const [browserPermission, setBrowserPermission] =
    useState<BrowserPushPermissionState>("default");
  const [leadErrors, setLeadErrors] = useState<{
    bill?: string;
    task?: string;
    event?: string;
    reminder?: string;
    quiet?: string;
  }>({});

  useEffect(() => {
    setBrowserPermission(getBrowserPushPermission());
  }, []);

  const notificationsDirty =
    prefs.in_app_notifications_enabled !==
      savedPrefs.in_app_notifications_enabled ||
    prefs.email_notifications_enabled !==
      savedPrefs.email_notifications_enabled ||
    prefs.push_notifications_enabled !==
      savedPrefs.push_notifications_enabled ||
    prefs.bill_lead_days !== savedPrefs.bill_lead_days ||
    prefs.task_lead_hours !== savedPrefs.task_lead_hours ||
    prefs.event_lead_minutes !== savedPrefs.event_lead_minutes ||
    prefs.reminder_lead_days !== savedPrefs.reminder_lead_days ||
    prefs.quiet_hours_enabled !== savedPrefs.quiet_hours_enabled ||
    prefs.quiet_hours_start !== savedPrefs.quiet_hours_start ||
    prefs.quiet_hours_end !== savedPrefs.quiet_hours_end;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors: typeof leadErrors = {};

    if (
      Number.isNaN(prefs.bill_lead_days) ||
      prefs.bill_lead_days < 0 ||
      prefs.bill_lead_days > 30
    ) {
      errors.bill = "Must be between 0 and 30 days.";
    }
    if (
      Number.isNaN(prefs.task_lead_hours) ||
      prefs.task_lead_hours < 0 ||
      prefs.task_lead_hours > 168
    ) {
      errors.task = "Must be between 0 and 168 hours.";
    }
    if (
      Number.isNaN(prefs.event_lead_minutes) ||
      prefs.event_lead_minutes < 0 ||
      prefs.event_lead_minutes > 43200
    ) {
      errors.event = "Must be between 0 and 43,200 minutes.";
    }
    if (
      Number.isNaN(prefs.reminder_lead_days) ||
      prefs.reminder_lead_days < 0 ||
      prefs.reminder_lead_days > 30
    ) {
      errors.reminder = "Must be between 0 and 30 days.";
    }
    if (
      prefs.quiet_hours_enabled &&
      (!prefs.quiet_hours_start || !prefs.quiet_hours_end)
    ) {
      errors.quiet = "Specify both quiet hours start and end times.";
    }

    if (Object.keys(errors).length > 0) {
      setLeadErrors(errors);
      return;
    }

    setLeadErrors({});
    await onSave();
  }

  async function handlePushClick() {
    await onEnableBrowserPush();
    setBrowserPermission(getBrowserPushPermission());
  }

  const permissionDescription =
    browserPermission === "unsupported"
      ? "Web Push is not supported in this browser environment."
      : browserPermission === "denied"
        ? "Browser permission is blocked. Allow notifications in your browser site settings to receive push alerts."
        : browserPermission === "granted"
          ? "Browser permission granted for this device."
          : "Browser permission has not been granted yet.";

  return (
    <div id="settings-notifications" className="space-y-4">
      <Card
        role="region"
        padding="lg"
        aria-labelledby="notifications-heading"
      >
        <CardHeader className="border-b border-[var(--color-border-subtle)] pb-4">
          <CardTitle id="notifications-heading">Notification Settings</CardTitle>
          <CardDescription>
            Choose delivery channels, lead times before deadlines, and quiet hours.
          </CardDescription>
        </CardHeader>

        <form noValidate onSubmit={handleSubmit} className="mt-5 space-y-5">
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
              Delivery Channels
            </h3>

            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] px-4 py-2.5 text-sm text-[var(--color-text-primary)]">
              <span>In-app notifications</span>
              <input
                type="checkbox"
                checked={prefs.in_app_notifications_enabled}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    in_app_notifications_enabled: e.target.checked,
                  }))
                }
                className="h-4 w-4 accent-[var(--color-accent-primary)]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] px-4 py-2.5 text-sm text-[var(--color-text-primary)]">
              <span>Email notifications</span>
              <input
                type="checkbox"
                checked={prefs.email_notifications_enabled}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    email_notifications_enabled: e.target.checked,
                  }))
                }
                className="h-4 w-4 accent-[var(--color-accent-primary)]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] px-4 py-2.5 text-sm text-[var(--color-text-primary)]">
              <div>
                <p>Web Push notifications</p>
                <p className="text-xs text-[var(--color-text-muted)]">
                  Requires both this preference and an active browser subscription below.
                </p>
              </div>
              <input
                type="checkbox"
                checked={prefs.push_notifications_enabled}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    push_notifications_enabled: e.target.checked,
                  }))
                }
                className="h-4 w-4 shrink-0 accent-[var(--color-accent-primary)]"
              />
            </label>
          </div>

          <div className="space-y-3 border-t border-[var(--color-border-subtle)] pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
              Advance Notice Lead Times
            </h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label="Bill Lead Time (days)"
                htmlFor="lead-bill"
                error={leadErrors.bill}
              >
                <Input
                  id="lead-bill"
                  type="number"
                  min={0}
                  max={30}
                  hasError={Boolean(leadErrors.bill)}
                  value={prefs.bill_lead_days}
                  onChange={(e) => {
                    setLeadErrors((prev) => ({ ...prev, bill: undefined }));
                    onChange((prev) => ({
                      ...prev,
                      bill_lead_days: Number(e.target.value),
                    }));
                  }}
                />
              </FormField>

              <FormField
                label="Task Lead Time (hours)"
                htmlFor="lead-task"
                error={leadErrors.task}
              >
                <Input
                  id="lead-task"
                  type="number"
                  min={0}
                  max={168}
                  hasError={Boolean(leadErrors.task)}
                  value={prefs.task_lead_hours}
                  onChange={(e) => {
                    setLeadErrors((prev) => ({ ...prev, task: undefined }));
                    onChange((prev) => ({
                      ...prev,
                      task_lead_hours: Number(e.target.value),
                    }));
                  }}
                />
              </FormField>

              <FormField
                label="Event Lead Time (minutes)"
                htmlFor="lead-event"
                error={leadErrors.event}
              >
                <Input
                  id="lead-event"
                  type="number"
                  min={0}
                  max={43200}
                  hasError={Boolean(leadErrors.event)}
                  value={prefs.event_lead_minutes}
                  onChange={(e) => {
                    setLeadErrors((prev) => ({ ...prev, event: undefined }));
                    onChange((prev) => ({
                      ...prev,
                      event_lead_minutes: Number(e.target.value),
                    }));
                  }}
                />
              </FormField>

              <FormField
                label="Reminder & Document Expiry Lead Time (days)"
                htmlFor="lead-doc"
                error={leadErrors.reminder}
              >
                <Input
                  id="lead-doc"
                  type="number"
                  min={0}
                  max={30}
                  hasError={Boolean(leadErrors.reminder)}
                  value={prefs.reminder_lead_days}
                  onChange={(e) => {
                    setLeadErrors((prev) => ({ ...prev, reminder: undefined }));
                    onChange((prev) => ({
                      ...prev,
                      reminder_lead_days: Number(e.target.value),
                    }));
                  }}
                />
              </FormField>
            </div>
          </div>

          <div className="space-y-3 border-t border-[var(--color-border-subtle)] pt-5">
            <label className="flex cursor-pointer items-center justify-between text-sm font-medium text-[var(--color-text-primary)]">
              <span>Enable Quiet Hours</span>
              <input
                type="checkbox"
                checked={prefs.quiet_hours_enabled}
                onChange={(e) => {
                  setLeadErrors((prev) => ({ ...prev, quiet: undefined }));
                  onChange((prev) => ({
                    ...prev,
                    quiet_hours_enabled: e.target.checked,
                    quiet_hours_start: prev.quiet_hours_start || "22:00",
                    quiet_hours_end: prev.quiet_hours_end || "07:00",
                  }));
                }}
                className="h-4 w-4 accent-[var(--color-accent-primary)]"
              />
            </label>

            {prefs.quiet_hours_enabled && (
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Quiet Start" htmlFor="qh-start">
                  <Input
                    id="qh-start"
                    type="time"
                    value={prefs.quiet_hours_start ?? "22:00"}
                    onChange={(e) => {
                      setLeadErrors((prev) => ({ ...prev, quiet: undefined }));
                      onChange((prev) => ({
                        ...prev,
                        quiet_hours_start: e.target.value,
                      }));
                    }}
                  />
                </FormField>
                <FormField label="Quiet End" htmlFor="qh-end">
                  <Input
                    id="qh-end"
                    type="time"
                    value={prefs.quiet_hours_end ?? "07:00"}
                    onChange={(e) => {
                      setLeadErrors((prev) => ({ ...prev, quiet: undefined }));
                      onChange((prev) => ({
                        ...prev,
                        quiet_hours_end: e.target.value,
                      }));
                    }}
                  />
                </FormField>
              </div>
            )}

            {leadErrors.quiet && (
              <p role="alert" className="text-xs text-[var(--color-error-text)]">
                {leadErrors.quiet}
              </p>
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--color-border-subtle)] pt-4">
            <Button
              type="button"
              variant="outline"
              disabled={saving || !notificationsDirty}
              onClick={() => {
                setLeadErrors({});
                onResetNotifications();
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {saving ? "Saving..." : "Save Notification Settings"}
            </Button>
          </div>
        </form>
      </Card>

      <Card padding="lg" aria-labelledby="push-subscriptions-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h3
              id="push-subscriptions-heading"
              className="text-base font-semibold text-[var(--color-text-primary)]"
            >
              Browser Web Push Subscriptions
            </h3>
            <p className="text-xs text-[var(--color-text-secondary)]">
              {vapid.configured
                ? "Server Web Push keys are configured. Register this browser to receive push alerts."
                : "Server VAPID keys are not configured; Web Push delivery is currently unavailable."}
            </p>
            <p className="text-xs text-[var(--color-text-muted)]">
              Browser permission:{" "}
              <span className="font-medium capitalize text-[var(--color-text-primary)]">
                {browserPermission}
              </span>{" "}
              — {permissionDescription}
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={pushBusy}
            onClick={() => void handlePushClick()}
          >
            <BellRing className="h-4 w-4" aria-hidden="true" />
            {pushBusy ? "Subscribing..." : "Enable Browser Push"}
          </Button>
        </div>

        {subs.length > 0 && (
          <ul className="mt-4 divide-y divide-[var(--color-border-subtle)] rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] px-3">
            {subs.map((sub) => (
              <li
                key={sub.id}
                className="flex items-center justify-between gap-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-[var(--color-text-primary)]">
                    {sub.endpoint}
                  </p>
                  <p className="text-[var(--color-text-muted)]">
                    Status: {sub.is_active ? "Active" : "Expired / Inactive"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onRemoveSub(sub.id)}
                  aria-label="Remove push subscription"
                  className="rounded-[var(--radius-md)] p-1.5 text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-error-bg)] hover:text-[var(--color-error-solid)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
