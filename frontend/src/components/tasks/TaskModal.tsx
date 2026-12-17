import type { FormEvent } from "react";
import { X } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { FormField, Input, Select, Textarea } from "@/components/ui/Input";
import type { Task, TaskPriority, TaskStatus } from "@/types/core";

export interface TaskFormState {
  title: string;
  description: string;
  category: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string;
  dueTime: string;
}

interface TaskModalProps {
  open: boolean;
  editingTask: Task | null;
  form: TaskFormState;
  formError: string | null;
  saving: boolean;
  onChange: (updater: (prev: TaskFormState) => TaskFormState) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
}

export function TaskModal({
  open,
  editingTask,
  form,
  formError,
  saving,
  onChange,
  onClose,
  onSubmit,
}: TaskModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
    >
      <div className="w-full max-w-lg rounded-[var(--radius-xl)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] p-6 shadow-[var(--shadow-md)]">
        <div className="flex items-center justify-between border-b border-[var(--color-border-subtle)] pb-4">
          <h2 id="task-modal-title" className="text-lg font-semibold text-[var(--color-text-primary)]">
            {editingTask ? "Edit task" : "New task"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[var(--radius-md)] p-1.5 text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-muted)] hover:text-[var(--color-text-primary)]"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="mt-5 space-y-4">
          <FormField label="Title" htmlFor="task-title">
            <Input
              id="task-title"
              required
              value={form.title}
              onChange={(e) => onChange((f) => ({ ...f, title: e.target.value }))}
              placeholder="e.g. Renew vehicle insurance"
            />
          </FormField>

          <FormField label="Description" htmlFor="task-description">
            <Textarea
              id="task-description"
              rows={2}
              value={form.description}
              onChange={(e) => onChange((f) => ({ ...f, description: e.target.value }))}
              placeholder="Optional notes or checklist details"
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Category" htmlFor="task-category">
              <Select
                id="task-category"
                value={form.category}
                onChange={(e) => onChange((f) => ({ ...f, category: e.target.value }))}
              >
                <option value="personal">Personal</option>
                <option value="home">Home</option>
                <option value="finance">Finance</option>
                <option value="work">Work</option>
                <option value="health">Health</option>
                <option value="documents">Documents</option>
              </Select>
            </FormField>

            <FormField label="Priority" htmlFor="task-priority">
              <Select
                id="task-priority"
                value={form.priority}
                onChange={(e) =>
                  onChange((f) => ({ ...f, priority: e.target.value as TaskPriority }))
                }
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </FormField>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Due date" htmlFor="task-due-date">
              <Input
                id="task-due-date"
                type="date"
                value={form.dueDate}
                onChange={(e) => onChange((f) => ({ ...f, dueDate: e.target.value }))}
              />
            </FormField>

            <FormField label="Due time (optional)" htmlFor="task-due-time">
              <Input
                id="task-due-time"
                type="time"
                value={form.dueTime}
                disabled={!form.dueDate}
                onChange={(e) => onChange((f) => ({ ...f, dueTime: e.target.value }))}
              />
            </FormField>
          </div>

          {editingTask && (
            <FormField label="Status" htmlFor="task-status">
              <Select
                id="task-status"
                value={form.status}
                onChange={(e) =>
                  onChange((f) => ({ ...f, status: e.target.value as TaskStatus }))
                }
              >
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </Select>
            </FormField>
          )}

          {formError && (
            <p
              role="alert"
              className="rounded-[var(--radius-md)] border border-[var(--color-error-border)] bg-[var(--color-error-bg)] px-3 py-2 text-xs text-[var(--color-error-text)]"
            >
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2.5 border-t border-[var(--color-border-subtle)] pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {saving ? "Saving..." : editingTask ? "Save Changes" : "Create Task"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
