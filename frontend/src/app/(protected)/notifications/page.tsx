"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CheckCheck,
  MailOpen,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";

import { useUserProfile } from "@/components/layout/UserProfileContext";
import { NotificationCard } from "@/components/notifications/NotificationCard";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
} from "@/components/ui/StateBlocks";
import { notificationsApi } from "@/lib/api-client";
import { toLocalDateInputValue } from "@/lib/format";
import type { NotificationItem } from "@/types/core";

type NotificationTab = "all" | "unread" | "read";

interface DateGroup {
  key: "today" | "yesterday" | "earlier";
  label: string;
  items: NotificationItem[];
}

function getPreviousDateKey(yyyyMmDd: string): string {
  const parts = yyyyMmDd.split("-").map(Number);
  const [year, month, day] = parts;
  if (
    parts.length !== 3 ||
    year === undefined ||
    month === undefined ||
    day === undefined ||
    Number.isNaN(year) ||
    Number.isNaN(month) ||
    Number.isNaN(day)
  ) {
    return "";
  }
  const dt = new Date(Date.UTC(year, month - 1, day - 1));
  return dt.toISOString().slice(0, 10);
}

function groupNotificationsByDate(
  items: NotificationItem[],
  timezone: string,
): DateGroup[] {
  const todayKey = toLocalDateInputValue(new Date().toISOString(), timezone);
  const yesterdayKey = getPreviousDateKey(todayKey);

  const today: NotificationItem[] = [];
  const yesterday: NotificationItem[] = [];
  const earlier: NotificationItem[] = [];

  for (const item of items) {
    const itemDateKey = toLocalDateInputValue(item.created_at, timezone);
    if (todayKey && itemDateKey === todayKey) {
      today.push(item);
    } else if (yesterdayKey && itemDateKey === yesterdayKey) {
      yesterday.push(item);
    } else {
      earlier.push(item);
    }
  }

  const groups: DateGroup[] = [];
  if (today.length > 0) {
    groups.push({ key: "today", label: "Today", items: today });
  }
  if (yesterday.length > 0) {
    groups.push({ key: "yesterday", label: "Yesterday", items: yesterday });
  }
  if (earlier.length > 0) {
    groups.push({ key: "earlier", label: "Earlier", items: earlier });
  }
  return groups;
}

export default function NotificationsPage() {
  const profile = useUserProfile();
  const prefs = profile?.preferences;
  const tz = prefs?.timezone ?? "Asia/Kolkata";

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [serverTotal, setServerTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  const [statusTab, setStatusTab] = useState<NotificationTab>("all");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");

  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await notificationsApi.list({ limit: 100 });
      setNotifications(res.items);
      setServerTotal(res.total);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load notifications",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  async function handleLoadMore() {
    if (loadingMore || notifications.length >= serverTotal) return;
    setLoadingMore(true);
    setError(null);
    try {
      const res = await notificationsApi.list({
        limit: 100,
        offset: notifications.length,
      });
      setNotifications((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const nextItems = res.items.filter((item) => !seen.has(item.id));
        return [...prev, ...nextItems];
      });
      setServerTotal(res.total);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load more notifications",
      );
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleMarkRead(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const updated = await notificationsApi.markRead(id);
      window.dispatchEvent(new CustomEvent("lifeos:notifications-updated"));
      setNotifications((prev) =>
        prev.map((n) => (n.id === updated.id ? updated : n)),
      );
      setLiveAnnouncement(`Marked "${updated.title}" as read.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to mark notification read",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkAllRead() {
    setMarkingAll(true);
    setError(null);
    try {
      await notificationsApi.markAllRead();
      window.dispatchEvent(new CustomEvent("lifeos:notifications-updated"));
      const readAt = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((n) =>
          n.status === "unread"
            ? { ...n, status: "read" as const, read_at: n.read_at ?? readAt }
            : n,
        ),
      );
      setLiveAnnouncement("All notifications marked as read.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to mark all read",
      );
    } finally {
      setMarkingAll(false);
    }
  }

  async function handleDismiss(id: string) {
    const target = notifications.find((n) => n.id === id);
    setBusyId(id);
    setError(null);
    try {
      await notificationsApi.dismiss(id);
      window.dispatchEvent(new CustomEvent("lifeos:notifications-updated"));
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      setServerTotal((prev) => Math.max(0, prev - 1));
      if (target) {
        setLiveAnnouncement(`Dismissed "${target.title}".`);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to dismiss notification",
      );
    } finally {
      setBusyId(null);
    }
  }

  function clearFilters() {
    setSearch("");
    setCategoryFilter("");
  }

  const unreadCount = notifications.filter((n) => n.status === "unread").length;
  const readCount = notifications.filter((n) => n.status === "read").length;
  const totalCount = Math.max(serverTotal, notifications.length);

  const normalizedQuery = search.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      notifications.filter((n) => {
        if (statusTab === "unread" && n.status !== "unread") return false;
        if (statusTab === "read" && n.status !== "read") return false;
        if (categoryFilter && n.resource_type !== categoryFilter) return false;
        if (!normalizedQuery) return true;
        return (
          n.title.toLowerCase().includes(normalizedQuery) ||
          n.body.toLowerCase().includes(normalizedQuery)
        );
      }),
    [notifications, statusTab, categoryFilter, normalizedQuery],
  );

  const grouped = useMemo(
    () => groupNotificationsByDate(filtered, tz),
    [filtered, tz],
  );

  const hasActiveFilters = Boolean(normalizedQuery || categoryFilter);

  const tabs: ReadonlyArray<{
    key: NotificationTab;
    label: string;
    count: number;
  }> = [
    { key: "all", label: "All", count: notifications.length },
    { key: "unread", label: "Unread", count: unreadCount },
    { key: "read", label: "Read", count: readCount },
  ];

  const emptyCopy = hasActiveFilters
    ? {
        title: "No matching notifications",
        description:
          "No notifications match your current search or category filter.",
      }
    : statusTab === "unread"
      ? {
          title: "No unread notifications",
          description: "You have read all incoming alerts.",
        }
      : statusTab === "read"
        ? {
            title: "No read notifications",
            description:
              "Notifications you mark as read will appear here for reference.",
          }
        : {
            title: "No notifications",
            description:
              "You are all caught up. Upcoming deadlines and reminders will appear here.",
          };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="sr-only" aria-live="polite" role="status">
        {liveAnnouncement}
      </div>

      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text-primary)]">
            Notifications
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            Alerts for bills, tasks, reminders, events, and confirmed document
            expiries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/settings"
            className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-3.5 text-sm font-medium text-[var(--color-text-primary)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-subtle)]"
          >
            <SlidersHorizontal
              className="h-4 w-4 text-[var(--color-text-muted)]"
              aria-hidden="true"
            />
            Preferences
          </Link>

          {unreadCount > 0 && (
            <Button
              type="button"
              variant="primary"
              loading={markingAll}
              onClick={() => void handleMarkAllRead()}
            >
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              Mark all read
            </Button>
          )}
        </div>
      </header>

      <section
        aria-label="Notification summary"
        className="grid gap-3 sm:grid-cols-3"
      >
        <div className="flex items-center justify-between rounded-[var(--radius-xl)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-5 py-4 shadow-[var(--shadow-xs)]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
              Total
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--color-text-primary)]">
              {totalCount}
            </p>
          </div>
          <span
            aria-hidden="true"
            className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-bg-subtle)] text-[var(--color-text-muted)]"
          >
            <Bell className="h-4 w-4" />
          </span>
        </div>

        <div
          className={`flex items-center justify-between rounded-[var(--radius-xl)] border px-5 py-4 shadow-[var(--shadow-xs)] ${
            unreadCount > 0
              ? "border-[var(--color-accent-border)] bg-[var(--color-accent-subtle)]/45"
              : "border-[var(--color-border-default)] bg-[var(--color-bg-surface)]"
          }`}
        >
          <div>
            <p
              className={`text-xs font-semibold uppercase tracking-wider ${
                unreadCount > 0
                  ? "text-[var(--color-accent-primary)]"
                  : "text-[var(--color-text-muted)]"
              }`}
            >
              Unread
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--color-text-primary)]">
              {unreadCount}
            </p>
          </div>
          <span
            aria-hidden="true"
            className={`flex h-9 w-9 items-center justify-center rounded-[var(--radius-lg)] ${
              unreadCount > 0
                ? "bg-[var(--color-bg-surface)] text-[var(--color-accent-primary)] shadow-[var(--shadow-xs)]"
                : "bg-[var(--color-bg-subtle)] text-[var(--color-text-muted)]"
            }`}
          >
            <Sparkles className="h-4 w-4" />
          </span>
        </div>

        <div className="flex items-center justify-between rounded-[var(--radius-xl)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-5 py-4 shadow-[var(--shadow-xs)]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
              Read
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--color-text-primary)]">
              {readCount}
            </p>
          </div>
          <span
            aria-hidden="true"
            className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-bg-subtle)] text-[var(--color-text-muted)]"
          >
            <MailOpen className="h-4 w-4" />
          </span>
        </div>
      </section>

      <Card padding="sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Notification status filter"
            className="grid grid-cols-3 gap-1.5 rounded-[var(--radius-lg)] border border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] p-1 sm:inline-flex"
          >
            {tabs.map((tab) => {
              const selected = statusTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setStatusTab(tab.key)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-md)] px-3 py-1.5 text-xs font-medium transition-colors duration-[var(--duration-fast)] ${
                    selected
                      ? "bg-[var(--color-accent-primary)] text-[var(--color-text-on-accent)] shadow-[var(--shadow-xs)]"
                      : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-surface)] hover:text-[var(--color-text-primary)]"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums leading-none ${
                      selected
                        ? "bg-white/20 text-[var(--color-text-on-accent)]"
                        : "bg-[var(--color-bg-muted)] text-[var(--color-text-muted)]"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3 lg:w-96">
            <div className="relative sm:col-span-2">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--color-text-subtle)]"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notifications..."
                aria-label="Search notifications"
                className="pl-9"
              />
            </div>

            <Select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">All categories</option>
              <option value="bill">Bills</option>
              <option value="task">Tasks</option>
              <option value="reminder">Reminders</option>
              <option value="event">Events</option>
              <option value="document">Documents</option>
            </Select>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="mt-3 flex items-center justify-between border-t border-[var(--color-border-subtle)] pt-2.5">
            <span className="text-xs text-[var(--color-text-muted)]">
              Showing {filtered.length} matching{" "}
              {filtered.length === 1 ? "notification" : "notifications"}
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-accent-primary)] hover:text-[var(--color-accent-hover)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Clear filters
            </button>
          </div>
        )}
      </Card>

      {error && (
        <ErrorBanner message={error} onRetry={() => void loadNotifications()} />
      )}

      {loading ? (
        <LoadingState label="Loading notifications..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={emptyCopy.title}
          description={emptyCopy.description}
          action={
            hasActiveFilters ? (
              <Button type="button" variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : statusTab !== "all" ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => setStatusTab("all")}
              >
                Show all notifications
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-6">
          {grouped.map((group) => (
            <section
              key={group.key}
              aria-labelledby={`notif-group-${group.key}`}
              className="space-y-3"
            >
              <div className="flex items-center justify-between">
                <h2
                  id={`notif-group-${group.key}`}
                  className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]"
                >
                  {group.label} ({group.items.length})
                </h2>
              </div>
              <ul className="space-y-2.5">
                {group.items.map((item) => (
                  <NotificationCard
                    key={item.id}
                    notification={item}
                    prefs={prefs}
                    busy={busyId === item.id || markingAll}
                    onMarkRead={(id) => void handleMarkRead(id)}
                    onDismiss={(id) => void handleDismiss(id)}
                  />
                ))}
              </ul>
            </section>
          ))}

          {notifications.length < serverTotal && (
            <div className="flex flex-col items-center gap-2 pt-2">
              <p className="text-xs text-[var(--color-text-muted)]">
                Showing {notifications.length} of {serverTotal} notifications
              </p>
              <Button
                type="button"
                variant="outline"
                loading={loadingMore}
                onClick={() => void handleLoadMore()}
              >
                Load more
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
