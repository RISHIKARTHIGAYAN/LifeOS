"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Plus, Search, X } from "lucide-react";

import { useUserProfile } from "@/components/layout/UserProfileContext";
import {
  getLinkedEntityLabel,
  ReminderCard,
} from "@/components/reminders/ReminderCard";
import {
  ReminderModal,
  type ReminderFieldErrors,
  type ReminderFormState,
} from "@/components/reminders/ReminderModal";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
} from "@/components/ui/StateBlocks";
import { billsApi, remindersApi, tasksApi } from "@/lib/api-client";
import {
  toLocalDateInputValue,
  toLocalTimeInputValue,
} from "@/lib/format";
import type { Bill, Reminder, Task } from "@/types/core";

type ReminderTab = "active" | "completed" | "dismissed" | "all";

const DEFAULT_FORM: ReminderFormState = {
  title: "",
  notes: "",
  remindDate: "",
  remindTime: "09:00",
  recurrenceRule: "none",
  entityType: "custom",
  entityId: "",
};

export default function RemindersPage() {
  const profile = useUserProfile();
  const prefs = profile?.preferences;
  const tz = prefs?.timezone ?? "Asia/Kolkata";

  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusTab, setStatusTab] = useState<ReminderTab>("active");
  const [search, setSearch] = useState("");
  const [entityFilter, setEntityFilter] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingReminder, setEditingReminder] = useState<Reminder | null>(null);
  const [form, setForm] = useState<ReminderFormState>(DEFAULT_FORM);
  const [fieldErrors, setFieldErrors] = useState<ReminderFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [remRes, taskRes, billRes] = await Promise.all([
        remindersApi.list({ limit: 100 }),
        tasksApi.list({ limit: 100 }),
        billsApi.list({ limit: 100 }),
      ]);
      setReminders(remRes.items);
      setTasks(taskRes.items);
      setBills(billRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load reminders");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const taskTitleById = useMemo(
    () => new Map(tasks.map((task) => [task.id, task.title])),
    [tasks],
  );
  const billTitleById = useMemo(
    () => new Map(bills.map((bill) => [bill.id, bill.title])),
    [bills],
  );

  function openCreateModal() {
    setEditingReminder(null);
    setForm(DEFAULT_FORM);
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(rem: Reminder) {
    setEditingReminder(rem);
    setForm({
      title: rem.title,
      notes: rem.notes ?? "",
      remindDate: toLocalDateInputValue(rem.remind_at, tz),
      remindTime: toLocalTimeInputValue(rem.remind_at, tz),
      recurrenceRule: rem.recurrence_rule,
      entityType: rem.entity_type,
      entityId: rem.entity_id ?? "",
    });
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
  }

  function clearFieldError(field: keyof ReminderFieldErrors) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const nextFieldErrors: ReminderFieldErrors = {};
    if (!form.title.trim()) {
      nextFieldErrors.title = "Title is required.";
    }
    if (!form.remindDate) {
      nextFieldErrors.remindDate = "Reminder date is required.";
    }
    if (!form.remindTime) {
      nextFieldErrors.remindTime = "Reminder time is required.";
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setFormError("Title and reminder date are required.");
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        notes: form.notes.trim() || null,
        remind_date: form.remindDate,
        remind_time: form.remindTime || "09:00",
        recurrence_rule: form.recurrenceRule,
        entity_type: form.entityType,
        entity_id:
          form.entityType === "custom" ? null : form.entityId || null,
      };
      if (editingReminder) {
        const updated = await remindersApi.update(editingReminder.id, payload);
        setReminders((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      } else {
        const created = await remindersApi.create(payload);
        setReminders((prev) => [created, ...prev]);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save reminder");
    } finally {
      setSaving(false);
    }
  }

  async function handleSnooze(id: string, minutes: number) {
    setBusyId(id);
    try {
      const updated = await remindersApi.snooze(id, { minutes });
      setReminders((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to snooze reminder");
    } finally {
      setBusyId(null);
    }
  }

  async function handleComplete(id: string) {
    setBusyId(id);
    try {
      const updated = await remindersApi.complete(id);
      setReminders((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to complete reminder");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDismiss(id: string) {
    setBusyId(id);
    try {
      const updated = await remindersApi.dismiss(id);
      setReminders((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to dismiss reminder");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setBusyId(id);
    try {
      await remindersApi.delete(id);
      setReminders((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete reminder");
    } finally {
      setBusyId(null);
    }
  }

  function clearFilters() {
    setSearch("");
    setEntityFilter("");
  }

  const activeReminders = reminders.filter(
    (r) => r.status === "scheduled" || r.status === "snoozed",
  );
  const activeCount = activeReminders.length;
  const overdueCount = activeReminders.filter((r) => r.is_overdue).length;
  const upcomingCount = activeReminders.filter((r) => !r.is_overdue).length;
  const completedCount = reminders.filter((r) => r.status === "completed").length;
  const dismissedCount = reminders.filter((r) => r.status === "dismissed").length;

  const tabFiltered = reminders.filter((rem) => {
    if (statusTab === "active") {
      return rem.status === "scheduled" || rem.status === "snoozed";
    }
    if (statusTab === "completed") return rem.status === "completed";
    if (statusTab === "dismissed") return rem.status === "dismissed";
    return true;
  });

  const normalizedQuery = search.trim().toLowerCase();
  const filtered = tabFiltered.filter((rem) => {
    if (entityFilter && rem.entity_type !== entityFilter) {
      return false;
    }
    if (!normalizedQuery) return true;
    const linkedLabel = getLinkedEntityLabel(
      rem,
      taskTitleById,
      billTitleById,
    ).toLowerCase();
    return (
      rem.title.toLowerCase().includes(normalizedQuery) ||
      (rem.notes?.toLowerCase().includes(normalizedQuery) ?? false) ||
      linkedLabel.includes(normalizedQuery)
    );
  });

  const hasActiveFilters = Boolean(normalizedQuery || entityFilter);
  const overdueList = filtered.filter(
    (r) => r.is_overdue && r.status !== "completed" && r.status !== "dismissed",
  );
  const upcomingList = filtered.filter(
    (r) => !(r.is_overdue && r.status !== "completed" && r.status !== "dismissed"),
  );

  const secondaryHeading =
    statusTab === "active"
      ? `Upcoming (${upcomingList.length})`
      : statusTab === "completed"
        ? `Completed (${upcomingList.length})`
        : statusTab === "dismissed"
          ? `Dismissed (${upcomingList.length})`
          : `Scheduled & History (${upcomingList.length})`;

  const tabs: ReadonlyArray<{ key: ReminderTab; label: string; count: number }> = [
    { key: "active", label: "Active", count: activeCount },
    { key: "completed", label: "Completed", count: completedCount },
    { key: "dismissed", label: "Dismissed", count: dismissedCount },
    { key: "all", label: "All", count: reminders.length },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text-primary)]">
            Reminders
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            Schedule one-time or recurring alerts in {tz}.{" "}
            {!loading && (
              <span className="text-[var(--color-text-muted)]">
                · {activeCount} active
                {overdueCount > 0 ? (
                  <span className="font-medium text-[var(--color-error-text)]">
                    {" "}
                    · {overdueCount} overdue
                  </span>
                ) : (
                  " · 0 overdue"
                )}{" "}
                · {upcomingCount} upcoming
              </span>
            )}
          </p>
        </div>

        <Button
          type="button"
          variant="primary"
          onClick={openCreateModal}
          className="w-full sm:w-auto"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Create Reminder
        </Button>
      </header>

      <Card padding="sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Reminder status tabs"
            className="grid grid-cols-2 gap-1.5 rounded-[var(--radius-lg)] border border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] p-1 sm:inline-flex sm:flex-wrap"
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
                placeholder="Search reminders..."
                aria-label="Search reminders"
                className="pl-9"
              />
            </div>

            <Select
              aria-label="Filter by linked item"
              value={entityFilter}
              onChange={(e) => setEntityFilter(e.target.value)}
            >
              <option value="">All links</option>
              <option value="custom">Standalone</option>
              <option value="task">Tasks</option>
              <option value="bill">Bills</option>
            </Select>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="mt-3 flex items-center justify-between border-t border-[var(--color-border-subtle)] pt-2.5">
            <span className="text-xs text-[var(--color-text-muted)]">
              Showing {filtered.length} matching reminder
              {filtered.length === 1 ? "" : "s"}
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

      {error && <ErrorBanner message={error} onRetry={() => void loadData()} />}

      {loading ? (
        <LoadingState label="Loading reminders..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={
            hasActiveFilters
              ? "No matching reminders"
              : "No reminders in this view"
          }
          description={
            hasActiveFilters
              ? "No reminders match your current search or link filter. Try clearing them."
              : "Set a reminder for a bill, task, or personal follow-up."
          }
          action={
            hasActiveFilters ? (
              <Button type="button" variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : (
              <Button type="button" variant="primary" onClick={openCreateModal}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Reminder
              </Button>
            )
          }
        />
      ) : (
        <div className="space-y-6">
          {overdueList.length > 0 && (
            <section aria-labelledby="past-due-heading" className="space-y-3">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-[var(--color-error-solid)]"
                />
                <h2
                  id="past-due-heading"
                  className="text-sm font-semibold text-[var(--color-error-text)]"
                >
                  Past Due ({overdueList.length})
                </h2>
              </div>
              <ul className="space-y-2.5">
                {overdueList.map((rem) => (
                  <ReminderCard
                    key={rem.id}
                    reminder={rem}
                    prefs={prefs}
                    taskTitleById={taskTitleById}
                    billTitleById={billTitleById}
                    busy={busyId === rem.id}
                    onSnooze={handleSnooze}
                    onComplete={handleComplete}
                    onDismiss={handleDismiss}
                    onEdit={openEditModal}
                    onDelete={handleDelete}
                  />
                ))}
              </ul>
            </section>
          )}

          {upcomingList.length > 0 && (
            <section aria-labelledby="scheduled-heading" className="space-y-3">
              <h2
                id="scheduled-heading"
                className="text-sm font-semibold text-[var(--color-text-secondary)]"
              >
                {secondaryHeading}
              </h2>
              <ul className="space-y-2.5">
                {upcomingList.map((rem) => (
                  <ReminderCard
                    key={rem.id}
                    reminder={rem}
                    prefs={prefs}
                    taskTitleById={taskTitleById}
                    billTitleById={billTitleById}
                    busy={busyId === rem.id}
                    onSnooze={handleSnooze}
                    onComplete={handleComplete}
                    onDismiss={handleDismiss}
                    onEdit={openEditModal}
                    onDelete={handleDelete}
                  />
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      <ReminderModal
        open={modalOpen}
        editingReminder={editingReminder}
        timezone={tz}
        tasks={tasks}
        bills={bills}
        form={form}
        fieldErrors={fieldErrors}
        formError={formError}
        saving={saving}
        onChange={setForm}
        onClearFieldError={clearFieldError}
        onClose={() => {
          if (!saving) setModalOpen(false);
        }}
        onSubmit={handleSubmit}
      />
    </div>
  );
}
