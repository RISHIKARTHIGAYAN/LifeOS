import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import RemindersPage from "@/app/(protected)/reminders/page";

const listRemindersMock = vi.fn();
const createReminderMock = vi.fn();
const updateReminderMock = vi.fn();
const snoozeMock = vi.fn();
const completeMock = vi.fn();
const dismissMock = vi.fn();
const deleteReminderMock = vi.fn();
const listTasksMock = vi.fn();
const listBillsMock = vi.fn();

vi.mock("@/lib/api-client", () => ({
  remindersApi: {
    list: (...args: unknown[]) => listRemindersMock(...args),
    create: (...args: unknown[]) => createReminderMock(...args),
    update: (...args: unknown[]) => updateReminderMock(...args),
    snooze: (...args: unknown[]) => snoozeMock(...args),
    complete: (...args: unknown[]) => completeMock(...args),
    dismiss: (...args: unknown[]) => dismissMock(...args),
    delete: (...args: unknown[]) => deleteReminderMock(...args),
  },
  tasksApi: {
    list: (...args: unknown[]) => listTasksMock(...args),
  },
  billsApi: {
    list: (...args: unknown[]) => listBillsMock(...args),
  },
}));

const sampleTasks = [
  {
    id: "t1",
    user_id: "u1",
    bill_id: null,
    document_id: null,
    title: "Renew passport",
    description: null,
    category: "documents",
    priority: "high",
    status: "pending",
    due_at: null,
    has_due_time: false,
    is_overdue: false,
    completed_at: null,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

const sampleBills = [
  {
    id: "b1",
    user_id: "u1",
    document_id: null,
    title: "Fiber Internet",
    vendor_name: "ACT",
    category: "utilities",
    amount: "999.00",
    currency_code: "INR",
    billing_cycle: "monthly",
    due_date: "2026-12-25",
    next_due_date: null,
    effective_due_date: "2026-12-25",
    auto_pay: false,
    status: "upcoming",
    effective_status: "upcoming",
    notes: null,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

const overdueReminder = {
  id: "r1",
  user_id: "u1",
  entity_type: "custom" as const,
  entity_id: null,
  title: "Call insurance agent",
  notes: "Ask about policy renewal",
  remind_at: "2026-12-10T04:00:00Z",
  effective_at: "2026-12-10T04:00:00Z",
  recurrence_rule: "none" as const,
  channel: "in_app" as const,
  status: "scheduled" as const,
  is_overdue: true,
  snoozed_until: null,
  completed_at: null,
  sent_at: null,
  created_at: "2026-12-09T00:00:00Z",
  updated_at: "2026-12-09T00:00:00Z",
};

const upcomingTaskReminder = {
  id: "r2",
  user_id: "u1",
  entity_type: "task" as const,
  entity_id: "t1",
  title: "Gather passport documents",
  notes: null,
  remind_at: "2099-12-20T04:00:00Z",
  effective_at: "2099-12-20T04:00:00Z",
  recurrence_rule: "weekly" as const,
  channel: "in_app" as const,
  status: "scheduled" as const,
  is_overdue: false,
  snoozed_until: null,
  completed_at: null,
  sent_at: null,
  created_at: "2026-12-09T00:00:00Z",
  updated_at: "2026-12-09T00:00:00Z",
};

const completedReminder = {
  id: "r3",
  user_id: "u1",
  entity_type: "bill" as const,
  entity_id: "b1",
  title: "Pay November internet",
  notes: null,
  remind_at: "2026-11-25T04:00:00Z",
  effective_at: "2026-11-25T04:00:00Z",
  recurrence_rule: "none" as const,
  channel: "in_app" as const,
  status: "completed" as const,
  is_overdue: false,
  snoozed_until: null,
  completed_at: "2026-11-25T05:00:00Z",
  sent_at: null,
  created_at: "2026-11-20T00:00:00Z",
  updated_at: "2026-11-25T05:00:00Z",
};

const dismissedReminder = {
  id: "r4",
  user_id: "u1",
  entity_type: "custom" as const,
  entity_id: null,
  title: "Optional webinar",
  notes: null,
  remind_at: "2026-12-01T04:00:00Z",
  effective_at: "2026-12-01T04:00:00Z",
  recurrence_rule: "none" as const,
  channel: "in_app" as const,
  status: "dismissed" as const,
  is_overdue: false,
  snoozed_until: null,
  completed_at: null,
  sent_at: null,
  created_at: "2026-11-28T00:00:00Z",
  updated_at: "2026-12-01T04:00:00Z",
};

describe("RemindersPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listTasksMock.mockResolvedValue({
      items: sampleTasks,
      total: sampleTasks.length,
      limit: 100,
      offset: 0,
    });
    listBillsMock.mockResolvedValue({
      items: sampleBills,
      total: sampleBills.length,
      limit: 100,
      offset: 0,
    });
  });

  it("loads reminder list with header counts and switches Active, Completed, Dismissed, and All tabs", async () => {
    listRemindersMock.mockResolvedValue({
      items: [overdueReminder, upcomingTaskReminder, completedReminder, dismissedReminder],
      total: 4,
      limit: 100,
      offset: 0,
    });

    render(<RemindersPage />);

    expect(screen.getByText("Loading reminders...")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Call insurance agent")).toBeInTheDocument();
    });

    // Header summary counts
    expect(screen.getByText(/2 active/i)).toBeInTheDocument();
    expect(screen.getByText(/1 overdue/i)).toBeInTheDocument();
    expect(screen.getByText(/1 upcoming/i)).toBeInTheDocument();

    // Active tab shows overdue & upcoming, resolves linked task & recurrence
    expect(screen.getByText(/Past Due \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Upcoming \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText("Task: Renew passport")).toBeInTheDocument();
    expect(screen.getByText("weekly")).toBeInTheDocument();
    expect(screen.queryByText("Pay November internet")).not.toBeInTheDocument();

    // Completed tab
    const completedTab = screen.getByRole("tab", { name: /Completed/i });
    fireEvent.click(completedTab);
    expect(completedTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Pay November internet")).toBeInTheDocument();
    expect(screen.getByText("Bill: Fiber Internet")).toBeInTheDocument();
    expect(screen.queryByText("Call insurance agent")).not.toBeInTheDocument();

    // Dismissed tab
    const dismissedTab = screen.getByRole("tab", { name: /Dismissed/i });
    fireEvent.click(dismissedTab);
    expect(dismissedTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Optional webinar")).toBeInTheDocument();
    expect(screen.queryByText("Pay November internet")).not.toBeInTheDocument();

    // All tab
    const allTab = screen.getByRole("tab", { name: /All/i });
    fireEvent.click(allTab);
    expect(allTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Call insurance agent")).toBeInTheDocument();
    expect(screen.getByText("Gather passport documents")).toBeInTheDocument();
    expect(screen.getByText("Pay November internet")).toBeInTheDocument();
    expect(screen.getByText("Optional webinar")).toBeInTheDocument();
  });

  it("shows error banner on load failure and retries", async () => {
    listRemindersMock.mockRejectedValueOnce(new Error("Network down"));
    listRemindersMock.mockResolvedValueOnce({
      items: [overdueReminder],
      total: 1,
      limit: 100,
      offset: 0,
    });

    render(<RemindersPage />);

    await waitFor(() => {
      expect(screen.getByText("Network down")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText("Call insurance agent")).toBeInTheDocument();
    });
  });

  it("creates reminders with recurrence and linked task/bill, and edits existing reminders", async () => {
    listRemindersMock.mockResolvedValue({
      items: [overdueReminder],
      total: 1,
      limit: 100,
      offset: 0,
    });
    createReminderMock
      .mockResolvedValueOnce({
        ...upcomingTaskReminder,
        id: "r-new-task",
        title: "Submit passport form",
        recurrence_rule: "daily",
      })
      .mockResolvedValueOnce({
        id: "r-new-bill",
        user_id: "u1",
        entity_type: "bill",
        entity_id: "b1",
        title: "Pay Fiber bill",
        notes: "Auto-debit check",
        remind_at: "2099-12-24T04:00:00Z",
        effective_at: "2099-12-24T04:00:00Z",
        recurrence_rule: "monthly",
        channel: "in_app",
        status: "scheduled",
        is_overdue: false,
        snoozed_until: null,
        completed_at: null,
        sent_at: null,
        created_at: "2026-12-10T00:00:00Z",
        updated_at: "2026-12-10T00:00:00Z",
      });
    updateReminderMock.mockResolvedValue({
      ...overdueReminder,
      title: "Call insurance agent (urgent)",
      notes: "Policy #123",
    });

    render(<RemindersPage />);
    await waitFor(() => {
      expect(screen.getByText("Call insurance agent")).toBeInTheDocument();
    });

    // Create recurring reminder linked to a task
    fireEvent.click(screen.getByRole("button", { name: /Create Reminder/i }));
    const dialog = screen.getByRole("dialog");

    fireEvent.change(within(dialog).getByLabelText(/Title/i), {
      target: { value: "Submit passport form" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Date/i), {
      target: { value: "2099-12-20" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Time/i), {
      target: { value: "10:15" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Recurrence/i), {
      target: { value: "daily" },
    });
    expect(
      within(dialog).getByText(/Completing advances to the next occurrence/i),
    ).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText(/Link to/i), {
      target: { value: "task" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Select Task/i), {
      target: { value: "t1" },
    });

    fireEvent.click(within(dialog).getByRole("button", { name: /Create Reminder/i }));

    await waitFor(() => {
      expect(createReminderMock).toHaveBeenCalledWith({
        title: "Submit passport form",
        notes: null,
        remind_date: "2099-12-20",
        remind_time: "10:15",
        recurrence_rule: "daily",
        entity_type: "task",
        entity_id: "t1",
      });
    });
    expect(screen.getByText("Submit passport form")).toBeInTheDocument();

    // Create monthly reminder linked to a bill
    fireEvent.click(screen.getByRole("button", { name: /Create Reminder/i }));
    const billDialog = screen.getByRole("dialog");

    fireEvent.change(within(billDialog).getByLabelText(/Title/i), {
      target: { value: "Pay Fiber bill" },
    });
    fireEvent.change(within(billDialog).getByLabelText(/Date/i), {
      target: { value: "2099-12-24" },
    });
    fireEvent.change(within(billDialog).getByLabelText(/Recurrence/i), {
      target: { value: "monthly" },
    });
    fireEvent.change(within(billDialog).getByLabelText(/Link to/i), {
      target: { value: "bill" },
    });
    fireEvent.change(within(billDialog).getByLabelText(/Select Bill/i), {
      target: { value: "b1" },
    });
    fireEvent.change(within(billDialog).getByLabelText(/Notes/i), {
      target: { value: "Auto-debit check" },
    });
    fireEvent.click(within(billDialog).getByRole("button", { name: /Create Reminder/i }));

    await waitFor(() => {
      expect(createReminderMock).toHaveBeenLastCalledWith({
        title: "Pay Fiber bill",
        notes: "Auto-debit check",
        remind_date: "2099-12-24",
        remind_time: "09:00",
        recurrence_rule: "monthly",
        entity_type: "bill",
        entity_id: "b1",
      });
    });
    expect(screen.getByText("Bill: Fiber Internet")).toBeInTheDocument();

    // Edit existing reminder
    fireEvent.click(screen.getByRole("button", { name: /Edit Call insurance agent/i }));
    const editDialog = screen.getByRole("dialog");
    expect(within(editDialog).getByText("Edit Reminder")).toBeInTheDocument();
    fireEvent.change(within(editDialog).getByLabelText(/Title/i), {
      target: { value: "Call insurance agent (urgent)" },
    });
    fireEvent.change(within(editDialog).getByLabelText(/Notes/i), {
      target: { value: "Policy #123" },
    });
    fireEvent.click(within(editDialog).getByRole("button", { name: /Save Changes/i }));

    await waitFor(() => {
      expect(updateReminderMock).toHaveBeenCalledWith(
        "r1",
        expect.objectContaining({
          title: "Call insurance agent (urgent)",
          notes: "Policy #123",
        }),
      );
    });
    expect(screen.getByText("Call insurance agent (urgent)")).toBeInTheDocument();
  });

  it("supports snooze (1h and +1d), complete, dismiss, and delete actions", async () => {
    listRemindersMock.mockResolvedValue({
      items: [overdueReminder, upcomingTaskReminder],
      total: 2,
      limit: 100,
      offset: 0,
    });
    snoozeMock
      .mockResolvedValueOnce({
        ...overdueReminder,
        status: "snoozed",
        is_overdue: false,
        snoozed_until: "2099-12-12T05:00:00Z",
        effective_at: "2099-12-12T05:00:00Z",
      })
      .mockResolvedValueOnce({
        ...overdueReminder,
        status: "snoozed",
        is_overdue: false,
        snoozed_until: "2099-12-13T05:00:00Z",
        effective_at: "2099-12-13T05:00:00Z",
      });
    completeMock.mockResolvedValue({
      ...overdueReminder,
      status: "completed",
      is_overdue: false,
      completed_at: "2026-12-13T05:00:00Z",
    });
    dismissMock.mockResolvedValue({
      ...upcomingTaskReminder,
      status: "dismissed",
      is_overdue: false,
    });
    deleteReminderMock.mockResolvedValue(undefined);

    render(<RemindersPage />);

    await waitFor(() => {
      expect(screen.getByText("Call insurance agent")).toBeInTheDocument();
    });
    expect(screen.getByText(/Past Due \(1\)/i)).toBeInTheDocument();

    // Snooze 1h
    fireEvent.click(screen.getByRole("button", { name: /Snooze 1h: Call insurance agent/i }));
    await waitFor(() => {
      expect(snoozeMock).toHaveBeenCalledWith("r1", { minutes: 60 });
    });

    // Snooze +1d
    fireEvent.click(screen.getByRole("button", { name: /Snooze 1 day: Call insurance agent/i }));
    await waitFor(() => {
      expect(snoozeMock).toHaveBeenCalledWith("r1", { minutes: 1440 });
    });

    // Complete one-time reminder (moves out of Active into Completed)
    fireEvent.click(screen.getByRole("button", { name: /Complete Call insurance agent/i }));
    await waitFor(() => {
      expect(completeMock).toHaveBeenCalledWith("r1");
    });
    expect(screen.queryByText("Call insurance agent")).not.toBeInTheDocument();

    // Dismiss active reminder (moves out of Active into Dismissed)
    fireEvent.click(screen.getByRole("button", { name: /Dismiss Gather passport documents/i }));
    await waitFor(() => {
      expect(dismissMock).toHaveBeenCalledWith("r2");
    });
    expect(screen.queryByText("Gather passport documents")).not.toBeInTheDocument();

    // Switch to Completed tab and delete completed reminder
    fireEvent.click(screen.getByRole("tab", { name: /Completed/i }));
    expect(screen.getByText("Call insurance agent")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Delete Call insurance agent/i }));
    await waitFor(() => {
      expect(deleteReminderMock).toHaveBeenCalledWith("r1");
    });
    expect(screen.queryByText("Call insurance agent")).not.toBeInTheDocument();
  });

  it("displays client-side and server-side validation errors in the modal", async () => {
    listRemindersMock.mockResolvedValue({
      items: [],
      total: 0,
      limit: 100,
      offset: 0,
    });
    createReminderMock.mockRejectedValue(
      new Error("Linked task not found"),
    );

    render(<RemindersPage />);
    await waitFor(() => {
      expect(listRemindersMock).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", { name: /Create Reminder/i }));
    const dialog = screen.getByRole("dialog");

    // Submit empty form -> client validation messages
    fireEvent.click(within(dialog).getByRole("button", { name: /Create Reminder/i }));
    expect(within(dialog).getByText("Title is required.")).toBeInTheDocument();
    expect(within(dialog).getByText("Reminder date is required.")).toBeInTheDocument();
    expect(createReminderMock).not.toHaveBeenCalled();

    // Fill valid fields and trigger server error
    fireEvent.change(within(dialog).getByLabelText(/Title/i), {
      target: { value: "Check policy" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Date/i), {
      target: { value: "2099-12-30" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /Create Reminder/i }));

    await waitFor(() => {
      expect(within(dialog).getByText("Linked task not found")).toBeInTheDocument();
    });
  });

  it("supports searching reminders, filtering by linked item type, and clearing filters", async () => {
    listRemindersMock.mockResolvedValue({
      items: [overdueReminder, upcomingTaskReminder, completedReminder],
      total: 3,
      limit: 100,
      offset: 0,
    });

    render(<RemindersPage />);
    await waitFor(() => {
      expect(screen.getByText("Call insurance agent")).toBeInTheDocument();
    });

    // Switch to All tab so all 3 are eligible
    fireEvent.click(screen.getByRole("tab", { name: /All/i }));
    expect(screen.getByText("Pay November internet")).toBeInTheDocument();

    // Search by linked task name
    fireEvent.change(screen.getByLabelText("Search reminders"), {
      target: { value: "passport" },
    });
    expect(screen.getByText("Gather passport documents")).toBeInTheDocument();
    expect(screen.queryByText("Call insurance agent")).not.toBeInTheDocument();
    expect(screen.queryByText("Pay November internet")).not.toBeInTheDocument();

    // Clear search and filter by entity type = bill
    fireEvent.change(screen.getByLabelText("Search reminders"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByLabelText("Filter by linked item"), {
      target: { value: "bill" },
    });
    expect(screen.getByText("Pay November internet")).toBeInTheDocument();
    expect(screen.queryByText("Gather passport documents")).not.toBeInTheDocument();

    // Clear filters restores all items
    fireEvent.click(screen.getByRole("button", { name: /Clear filters/i }));
    expect(screen.getByText("Call insurance agent")).toBeInTheDocument();
    expect(screen.getByText("Gather passport documents")).toBeInTheDocument();
    expect(screen.getByText("Pay November internet")).toBeInTheDocument();
  });
});
