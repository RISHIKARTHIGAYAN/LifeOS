import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import TasksPage from "@/app/(protected)/tasks/page";

const listTasksMock = vi.fn();
const createTaskMock = vi.fn();
const updateTaskMock = vi.fn();
const deleteTaskMock = vi.fn();

vi.mock("@/lib/api-client", () => ({
  tasksApi: {
    list: (...args: unknown[]) => listTasksMock(...args),
    create: (...args: unknown[]) => createTaskMock(...args),
    update: (...args: unknown[]) => updateTaskMock(...args),
    delete: (...args: unknown[]) => deleteTaskMock(...args),
  },
}));

const baseTask = {
  id: "t1",
  user_id: "u1",
  bill_id: null,
  document_id: null,
  title: "Pay maintenance",
  description: "Society monthly fee",
  category: "home",
  priority: "high" as const,
  status: "pending" as const,
  due_at: null,
  has_due_time: false,
  is_overdue: false,
  completed_at: null,
  created_at: "2026-12-12T00:00:00Z",
  updated_at: "2026-12-12T00:00:00Z",
};

describe("TasksPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders tasks, creates a new task, and toggles completion", async () => {
    listTasksMock.mockResolvedValue({
      items: [baseTask],
      total: 1,
      limit: 100,
      offset: 0,
    });
    createTaskMock.mockResolvedValue({
      ...baseTask,
      id: "t2",
      title: "Book dentist",
      priority: "medium",
    });
    updateTaskMock.mockResolvedValue({
      ...baseTask,
      status: "completed",
      completed_at: "2026-12-12T10:00:00Z",
    });

    render(<TasksPage />);

    await waitFor(() => {
      expect(screen.getByText("Pay maintenance")).toBeInTheDocument();
    });

    // Toggle complete
    fireEvent.click(screen.getByRole("button", { name: /Mark Pay maintenance complete/i }));
    await waitFor(() => {
      expect(updateTaskMock).toHaveBeenCalledWith("t1", { status: "completed" });
    });

    // Create task via modal
    fireEvent.click(screen.getByRole("button", { name: /New Task/i }));
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Book dentist" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create Task/i }));

    await waitFor(() => {
      expect(createTaskMock).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Book dentist",
          due_date: null,
          due_time: null,
        }),
      );
    });
    expect(screen.getByText("Book dentist")).toBeInTheDocument();
  });

  it("submits YYYY-MM-DD due_date and HH:MM due_time, edits, and deletes tasks", async () => {
    listTasksMock.mockResolvedValue({
      items: [baseTask],
      total: 1,
      limit: 100,
      offset: 0,
    });
    createTaskMock.mockResolvedValue({
      ...baseTask,
      id: "t3",
      title: "Renew passport",
      priority: "urgent",
      category: "documents",
      due_at: "2026-12-20T14:30:00Z",
      has_due_time: true,
    });
    updateTaskMock.mockResolvedValue({
      ...baseTask,
      title: "Pay maintenance (updated)",
      priority: "urgent",
    });
    deleteTaskMock.mockResolvedValue(undefined);

    render(<TasksPage />);
    await waitFor(() => {
      expect(screen.getByText("Pay maintenance")).toBeInTheDocument();
    });

    // Create with due date and due time
    fireEvent.click(screen.getByRole("button", { name: /New Task/i }));
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Renew passport" },
    });
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "documents" },
    });
    fireEvent.change(screen.getByLabelText("Priority"), {
      target: { value: "urgent" },
    });
    fireEvent.change(screen.getByLabelText("Due date"), {
      target: { value: "2026-12-20" },
    });
    fireEvent.change(screen.getByLabelText("Due time (optional)"), {
      target: { value: "14:30" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create Task/i }));

    await waitFor(() => {
      expect(createTaskMock).toHaveBeenCalledWith({
        title: "Renew passport",
        description: null,
        category: "documents",
        priority: "urgent",
        due_date: "2026-12-20",
        due_time: "14:30",
      });
    });

    // Edit existing task
    fireEvent.click(screen.getByRole("button", { name: /Edit Pay maintenance/i }));
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Pay maintenance (updated)" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Changes/i }));

    await waitFor(() => {
      expect(updateTaskMock).toHaveBeenCalledWith(
        "t1",
        expect.objectContaining({
          title: "Pay maintenance (updated)",
        }),
      );
    });

    // Delete task
    fireEvent.click(screen.getByRole("button", { name: /Delete Pay maintenance \(updated\)/i }));
    await waitFor(() => {
      expect(deleteTaskMock).toHaveBeenCalledWith("t1");
    });
  });

  it("supports search, filters, sorting, and clearing filters", async () => {
    listTasksMock.mockResolvedValue({
      items: [],
      total: 0,
      limit: 100,
      offset: 0,
    });

    render(<TasksPage />);
    await waitFor(() => {
      expect(listTasksMock).toHaveBeenCalled();
    });

    fireEvent.change(screen.getByLabelText("Search tasks"), {
      target: { value: "tax" },
    });
    fireEvent.change(screen.getByLabelText("Filter by priority"), {
      target: { value: "urgent" },
    });
    fireEvent.change(screen.getByLabelText("Sort tasks"), {
      target: { value: "priority:desc" },
    });

    await waitFor(() => {
      expect(listTasksMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          q: "tax",
          priority: "urgent",
          sort_by: "priority",
          sort_order: "desc",
        }),
      );
    });

    const clearButtons = screen.getAllByRole("button", { name: /Clear filters/i });
    fireEvent.click(clearButtons[0]!);
    await waitFor(() => {
      expect(listTasksMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          q: undefined,
          priority: undefined,
        }),
      );
    });
  });
});
