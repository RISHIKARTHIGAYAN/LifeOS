"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, Pencil, Plus, RotateCcw, Search, Trash2, X } from "lucide-react";

import { useUserProfile } from "@/components/layout/UserProfileContext";
import { TaskModal, type TaskFormState } from "@/components/tasks/TaskModal";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  PriorityBadge,
  StatusBadge,
} from "@/components/ui/StateBlocks";
import { tasksApi } from "@/lib/api-client";
import {
  formatDateTimeInTz,
  toLocalDateInputValue,
  toLocalTimeInputValue,
} from "@/lib/format";
import type { Task } from "@/types/core";

const DEFAULT_FORM: TaskFormState = {
  title: "",
  description: "",
  category: "personal",
  priority: "medium",
  status: "pending",
  dueDate: "",
  dueTime: "",
};

export default function TasksPage() {
  const profile = useUserProfile();
  const prefs = profile?.preferences;
  const tz = prefs?.timezone ?? "Asia/Kolkata";

  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [timeframeFilter, setTimeframeFilter] = useState("");
  const [sortBy, setSortBy] = useState<"due_at" | "priority" | "created_at">("due_at");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [form, setForm] = useState<TaskFormState>(DEFAULT_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const fetchTasks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await tasksApi.list({
        q: search.trim() || undefined,
        status: statusFilter || undefined,
        priority: priorityFilter || undefined,
        timeframe: timeframeFilter || undefined,
        sort_by: sortBy,
        sort_order: sortOrder,
        limit: 100,
      });
      setTasks(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load tasks");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, priorityFilter, timeframeFilter, sortBy, sortOrder]);

  useEffect(() => {
    void fetchTasks();
  }, [fetchTasks]);

  function openCreateModal() {
    setEditingTask(null);
    setForm(DEFAULT_FORM);
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(task: Task) {
    setEditingTask(task);
    setForm({
      title: task.title,
      description: task.description ?? "",
      category: task.category,
      priority: task.priority,
      status: task.status,
      dueDate: toLocalDateInputValue(task.due_at ?? "", tz),
      dueTime: task.has_due_time ? toLocalTimeInputValue(task.due_at ?? "", tz) : "",
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) {
      setFormError("Task title is required.");
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const dueDate = form.dueDate || null;
      const dueTime = form.dueDate && form.dueTime ? form.dueTime : null;

      if (editingTask) {
        const updated = await tasksApi.update(editingTask.id, {
          title: form.title.trim(),
          description: form.description.trim() || null,
          category: form.category,
          priority: form.priority,
          status: form.status,
          due_date: dueDate,
          due_time: dueTime,
        });
        setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      } else {
        const created = await tasksApi.create({
          title: form.title.trim(),
          description: form.description.trim() || null,
          category: form.category,
          priority: form.priority,
          due_date: dueDate,
          due_time: dueTime,
        });
        setTasks((prev) => [created, ...prev]);
      }

      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save task");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleComplete(task: Task) {
    const nextStatus = task.status === "completed" ? "pending" : "completed";
    try {
      const updated = await tasksApi.update(task.id, { status: nextStatus });
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update task");
    }
  }

  async function handleDelete(task: Task) {
    try {
      await tasksApi.delete(task.id);
      setTasks((prev) => prev.filter((t) => t.id !== task.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete task");
    }
  }

  function clearFilters() {
    setSearch("");
    setStatusFilter("");
    setPriorityFilter("");
    setTimeframeFilter("");
  }

  const hasActiveFilters = Boolean(
    search.trim() || statusFilter || priorityFilter || timeframeFilter,
  );
  const overdueCount = tasks.filter((t) => t.is_overdue && t.status !== "completed").length;
  const openCount = tasks.filter((t) => t.status !== "completed" && t.status !== "cancelled").length;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text-primary)]">
            Tasks
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            Manage personal actions, deadlines, and priorities.{" "}
            {!loading && (
              <span className="text-[var(--color-text-muted)]">
                · {openCount} open{overdueCount > 0 ? ` · ${overdueCount} overdue` : ""}
              </span>
            )}
          </p>
        </div>
        <Button type="button" variant="primary" onClick={openCreateModal}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Task
        </Button>
      </header>

      <Card padding="sm">
        <div className="grid gap-3 md:grid-cols-6">
          <div className="relative md:col-span-2">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--color-text-subtle)]"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks..."
              aria-label="Search tasks"
              className="pl-9"
            />
          </div>

          <Select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </Select>

          <Select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
          >
            <option value="">All priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </Select>

          <Select
            aria-label="Filter by timeframe"
            value={timeframeFilter}
            onChange={(e) => setTimeframeFilter(e.target.value)}
          >
            <option value="">Any time</option>
            <option value="overdue">Overdue</option>
            <option value="today">Today</option>
            <option value="upcoming">Upcoming</option>
          </Select>

          <Select
            aria-label="Sort tasks"
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [field, order] = e.target.value.split(":") as [
                "due_at" | "priority" | "created_at",
                "asc" | "desc",
              ];
              setSortBy(field);
              setSortOrder(order);
            }}
          >
            <option value="due_at:asc">Due date (earliest)</option>
            <option value="due_at:desc">Due date (latest)</option>
            <option value="priority:desc">Priority (highest)</option>
            <option value="created_at:desc">Recently added</option>
          </Select>
        </div>

        {hasActiveFilters && (
          <div className="mt-3 flex items-center justify-between border-t border-[var(--color-border-subtle)] pt-2.5">
            <span className="text-xs text-[var(--color-text-muted)]">
              Showing {tasks.length} filtered task{tasks.length === 1 ? "" : "s"}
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

      {error && <ErrorBanner message={error} onRetry={() => void fetchTasks()} />}

      {loading ? (
        <LoadingState label="Loading tasks..." />
      ) : tasks.length === 0 ? (
        <EmptyState
          title="No tasks found"
          description={
            hasActiveFilters
              ? "No tasks match your current filters. Try clearing or adjusting them."
              : "Create your first task to start organizing your personal operations."
          }
          action={
            hasActiveFilters ? (
              <Button type="button" variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : (
              <Button type="button" variant="primary" onClick={openCreateModal}>
                Create a task
              </Button>
            )
          }
        />
      ) : (
        <ul className="space-y-2.5">
          {tasks.map((task) => {
            const isDone = task.status === "completed";
            const isOverdue = task.is_overdue && !isDone;
            return (
              <li
                key={task.id}
                className={`flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-xl)] border px-5 py-4 shadow-[var(--shadow-xs)] transition-colors duration-[var(--duration-fast)] ${
                  isOverdue
                    ? "border-[var(--color-error-border)] bg-[var(--color-error-bg)]/35"
                    : "border-[var(--color-border-default)] bg-[var(--color-bg-surface)] hover:border-[var(--color-border-strong)]"
                }`}
              >
                <div className="flex min-w-0 flex-1 items-start gap-3.5">
                  <button
                    type="button"
                    onClick={() => void handleToggleComplete(task)}
                    aria-label={isDone ? `Reopen ${task.title}` : `Mark ${task.title} complete`}
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors duration-[var(--duration-fast)] ${
                      isDone
                        ? "border-[var(--color-success-solid)] bg-[var(--color-success-solid)] text-white"
                        : "border-[var(--color-border-strong)] bg-[var(--color-bg-surface)] text-transparent hover:border-[var(--color-accent-primary)]"
                    }`}
                  >
                    {isDone ? <Check className="h-3.5 w-3.5" /> : <RotateCcw className="h-3 w-3" />}
                  </button>

                  <div className="min-w-0">
                    <p
                      className={`text-sm font-medium ${
                        isDone
                          ? "text-[var(--color-text-muted)] line-through"
                          : "text-[var(--color-text-primary)]"
                      }`}
                    >
                      {task.title}
                    </p>
                    {task.description && (
                      <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
                        {task.description}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      <PriorityBadge priority={task.priority} />
                      <StatusBadge status={task.status} />
                      <span className="rounded-full bg-[var(--color-bg-muted)] px-2.5 py-0.5 text-[var(--color-text-secondary)] capitalize">
                        {task.category}
                      </span>
                      {task.due_at && (
                        <span
                          className={
                            isOverdue
                              ? "font-medium text-[var(--color-error-text)]"
                              : "text-[var(--color-text-muted)]"
                          }
                        >
                          {isOverdue ? "Overdue · " : "Due "}
                          {formatDateTimeInTz(task.due_at, prefs, task.has_due_time)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditModal(task)}
                    aria-label={`Edit ${task.title}`}
                    className="rounded-[var(--radius-md)] p-2 text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-muted)] hover:text-[var(--color-text-primary)]"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(task)}
                    aria-label={`Delete ${task.title}`}
                    className="rounded-[var(--radius-md)] p-2 text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-error-bg)] hover:text-[var(--color-error-solid)]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <TaskModal
        open={modalOpen}
        editingTask={editingTask}
        form={form}
        formError={formError}
        saving={saving}
        onChange={setForm}
        onClose={() => setModalOpen(false)}
        onSubmit={handleSave}
      />
    </div>
  );
}
