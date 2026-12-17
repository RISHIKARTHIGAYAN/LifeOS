import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import NotificationsPage from "@/app/(protected)/notifications/page";
import { UserProfileProvider } from "@/components/layout/UserProfileContext";
import type { UserProfile } from "@/types/auth";

const listNotifsMock = vi.fn();
const markReadMock = vi.fn();
const markAllReadMock = vi.fn();
const dismissNotifMock = vi.fn();

vi.mock("@/lib/api-client", () => ({
  notificationsApi: {
    list: (...args: unknown[]) => listNotifsMock(...args),
    markRead: (...args: unknown[]) => markReadMock(...args),
    markAllRead: (...args: unknown[]) => markAllReadMock(...args),
    dismiss: (...args: unknown[]) => dismissNotifMock(...args),
  },
}));

const nowIso = new Date().toISOString();
const yesterdayIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
const earlierIso = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();

const unreadBillNotif = {
  id: "n1",
  user_id: "u1",
  reminder_id: null,
  title: "Overdue bill: Fiber Internet",
  body: "INR 999.00 is past due.",
  notification_type: "bill_overdue",
  resource_type: "bill",
  resource_id: "b1",
  action_url: "/bills",
  status: "unread" as const,
  in_app_status: "delivered",
  email_status: "sent",
  push_status: "disabled",
  read_at: null,
  created_at: nowIso,
};

const unreadTaskNotif = {
  id: "n2",
  user_id: "u1",
  reminder_id: null,
  title: "Task due soon: Submit tax proof",
  body: "Due in 4 hours.",
  notification_type: "task_due",
  resource_type: "task",
  resource_id: "t1",
  action_url: "/tasks",
  status: "unread" as const,
  in_app_status: "delivered",
  email_status: "disabled",
  push_status: "delivered",
  read_at: null,
  created_at: yesterdayIso,
};

const readDocNotif = {
  id: "n3",
  user_id: "u1",
  reminder_id: null,
  title: "Passport expiring soon",
  body: "Expires in 14 days.",
  notification_type: "document_expiry",
  resource_type: "document",
  resource_id: "d1",
  action_url: "/vault/d1",
  status: "read" as const,
  in_app_status: "delivered",
  email_status: "sent",
  push_status: "disabled",
  read_at: earlierIso,
  created_at: earlierIso,
};

describe("NotificationsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads notifications with summary counts, date grouping, and unread/read visual states", async () => {
    listNotifsMock.mockResolvedValue({
      items: [unreadBillNotif, unreadTaskNotif, readDocNotif],
      total: 3,
      limit: 100,
      offset: 0,
    });

    render(<NotificationsPage />);

    expect(screen.getByText("Loading notifications...")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Overdue bill: Fiber Internet")).toBeInTheDocument();
    });

    // Summary indicators
    const summaryRegion = screen.getByRole("region", { name: /Notification summary/i });
    expect(within(summaryRegion).getByText("3")).toBeInTheDocument();
    expect(within(summaryRegion).getByText("2")).toBeInTheDocument();
    expect(within(summaryRegion).getByText("1")).toBeInTheDocument();

    // Date groups
    expect(screen.getByRole("heading", { name: /Today \(1\)/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Yesterday \(1\)/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Earlier \(1\)/i })).toBeInTheDocument();

    // Semantic category labels & visual state attributes
    expect(screen.getByText("Overdue bill")).toBeInTheDocument();
    expect(screen.getByText("Task")).toBeInTheDocument();
    expect(screen.getByText("Document")).toBeInTheDocument();

    const listItems = screen.getAllByRole("listitem");
    expect(listItems[0]).toHaveAttribute("data-status", "unread");
    expect(listItems[2]).toHaveAttribute("data-status", "read");

    // Action & preferences navigation links
    expect(
      screen.getByRole("link", { name: /View Overdue bill: Fiber Internet/i }),
    ).toHaveAttribute("href", "/bills");
    expect(
      screen.getByRole("link", { name: /View Passport expiring soon/i }),
    ).toHaveAttribute("href", "/vault/d1");
    expect(screen.getByRole("link", { name: /Preferences/i })).toHaveAttribute(
      "href",
      "/settings",
    );
  });

  it("filters by All, Unread, Read tabs, category, and search query", async () => {
    listNotifsMock.mockResolvedValue({
      items: [unreadBillNotif, unreadTaskNotif, readDocNotif],
      total: 3,
      limit: 100,
      offset: 0,
    });

    render(<NotificationsPage />);
    await waitFor(() => {
      expect(screen.getByText("Overdue bill: Fiber Internet")).toBeInTheDocument();
    });

    // Unread tab
    const unreadTab = screen.getByRole("tab", { name: /Unread/i });
    fireEvent.click(unreadTab);
    expect(unreadTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Overdue bill: Fiber Internet")).toBeInTheDocument();
    expect(screen.getByText("Task due soon: Submit tax proof")).toBeInTheDocument();
    expect(screen.queryByText("Passport expiring soon")).not.toBeInTheDocument();

    // Read tab
    const readTab = screen.getByRole("tab", { name: /^Read\b/i });
    fireEvent.click(readTab);
    expect(readTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Passport expiring soon")).toBeInTheDocument();
    expect(screen.queryByText("Overdue bill: Fiber Internet")).not.toBeInTheDocument();

    // Back to All tab, then search + category filter
    fireEvent.click(screen.getByRole("tab", { name: /All/i }));
    fireEvent.change(screen.getByLabelText("Search notifications"), {
      target: { value: "tax" },
    });
    expect(screen.getByText("Task due soon: Submit tax proof")).toBeInTheDocument();
    expect(screen.queryByText("Overdue bill: Fiber Internet")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search notifications"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByLabelText("Filter by category"), {
      target: { value: "document" },
    });
    expect(screen.getByText("Passport expiring soon")).toBeInTheDocument();
    expect(screen.queryByText("Task due soon: Submit tax proof")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Clear filters/i }));
    expect(screen.getByText("Overdue bill: Fiber Internet")).toBeInTheDocument();
    expect(screen.getByText("Task due soon: Submit tax proof")).toBeInTheDocument();
    expect(screen.getByText("Passport expiring soon")).toBeInTheDocument();
  });

  it("supports marking individual notification read, marking all read, and dismissing", async () => {
    listNotifsMock.mockResolvedValue({
      items: [unreadBillNotif, unreadTaskNotif],
      total: 2,
      limit: 100,
      offset: 0,
    });
    markReadMock.mockResolvedValue({
      ...unreadBillNotif,
      status: "read",
      read_at: nowIso,
    });
    markAllReadMock.mockResolvedValue({ unread_count: 0 });
    dismissNotifMock.mockResolvedValue(undefined);

    render(<NotificationsPage />);
    await waitFor(() => {
      expect(screen.getByText("Overdue bill: Fiber Internet")).toBeInTheDocument();
    });

    // Mark individual read
    fireEvent.click(
      screen.getByRole("button", { name: /Mark Overdue bill: Fiber Internet read/i }),
    );
    await waitFor(() => {
      expect(markReadMock).toHaveBeenCalledWith("n1");
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      /Marked "Overdue bill: Fiber Internet" as read/i,
    );

    // Mark all read
    fireEvent.click(screen.getByRole("button", { name: /Mark all read/i }));
    await waitFor(() => {
      expect(markAllReadMock).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole("button", { name: /Mark all read/i })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      /All notifications marked as read/i,
    );

    // Dismiss
    fireEvent.click(
      screen.getByRole("button", { name: /Dismiss Task due soon: Submit tax proof/i }),
    );
    await waitFor(() => {
      expect(dismissNotifMock).toHaveBeenCalledWith("n2");
    });
    expect(screen.queryByText("Task due soon: Submit tax proof")).not.toBeInTheDocument();
  });

  it("renders empty state and handles load error with retry", async () => {
    listNotifsMock.mockRejectedValueOnce(new Error("Service temporarily unavailable"));
    listNotifsMock.mockResolvedValueOnce({
      items: [],
      total: 0,
      limit: 100,
      offset: 0,
    });

    render(<NotificationsPage />);

    await waitFor(() => {
      expect(screen.getByText("Service temporarily unavailable")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText("No notifications")).toBeInTheDocument();
    });
    expect(
      screen.getByText(/You are all caught up/i),
    ).toBeInTheDocument();
  });

  it("formats timestamps using user locale and timezone preferences and supports Load more pagination", async () => {
    const usProfile: UserProfile = {
      id: "u1",
      email: "sam@example.com",
      full_name: "Sam",
      avatar_url: null,
      role: "user",
      created_at: "2026-12-01T00:00:00Z",
      preferences: {
        currency_code: "USD",
        locale: "en-US",
        timezone: "America/New_York",
        date_format: "MM/DD/YYYY",
        in_app_notifications_enabled: true,
        email_notifications_enabled: true,
        push_notifications_enabled: false,
        ai_auto_extract_enabled: true,
        reminder_lead_days: 3,
        bill_lead_days: 3,
        event_lead_minutes: 60,
        task_lead_hours: 24,
        quiet_hours_enabled: false,
        quiet_hours_start: null,
        quiet_hours_end: null,
      },
    };

    const fixedNotif = {
      ...readDocNotif,
      id: "n-fixed",
      created_at: "2026-11-15T15:30:00Z", // 10:30 AM in America/New_York (EST)
    };
    const pagedNotif = {
      ...unreadTaskNotif,
      id: "n-page2",
      title: "Second page reminder",
      created_at: "2026-11-10T12:00:00Z",
    };

    listNotifsMock
      .mockResolvedValueOnce({
        items: [fixedNotif],
        total: 2,
        limit: 100,
        offset: 0,
      })
      .mockResolvedValueOnce({
        items: [pagedNotif],
        total: 2,
        limit: 100,
        offset: 1,
      });

    render(
      <UserProfileProvider profile={usProfile}>
        <NotificationsPage />
      </UserProfileProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Passport expiring soon")).toBeInTheDocument();
    });

    // en-US in America/New_York: "Nov 15, 2026, 10:30 AM"
    expect(screen.getByText(/Nov 15, 2026/i)).toBeInTheDocument();
    expect(screen.getByText(/10:30 AM/i)).toBeInTheDocument();

    // Load more pagination
    expect(screen.getByText("Showing 1 of 2 notifications")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Load more/i }));

    await waitFor(() => {
      expect(listNotifsMock).toHaveBeenLastCalledWith({
        limit: 100,
        offset: 1,
      });
    });
    expect(screen.getByText("Second page reminder")).toBeInTheDocument();
  });
});
