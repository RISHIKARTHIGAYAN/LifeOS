import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ProtectedLayout from "@/app/(protected)/layout";

const replaceMock = vi.fn();
const routerMock = { replace: replaceMock };
const refreshMock = vi.fn();
const logoutMock = vi.fn();
const getMeMock = vi.fn();
const getAccessTokenMock = vi.fn();
const clearAuthSessionMock = vi.fn();
const unreadCountMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
  usePathname: () => "/dashboard",
}));

vi.mock("@/lib/api-client", () => ({
  ApiClientError: class ApiClientError extends Error {
    status: number;
    code: string;
    constructor(message: string, status: number, code = "API_ERROR") {
      super(message);
      this.status = status;
      this.code = code;
    }
  },
  getAccessToken: () => getAccessTokenMock(),
  clearAuthSession: () => clearAuthSessionMock(),
  authApi: {
    refresh: () => refreshMock(),
    getMe: () => getMeMock(),
    logout: () => logoutMock(),
  },
  notificationsApi: {
    unreadCount: () => unreadCountMock(),
  },
}));

describe("ProtectedLayout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    logoutMock.mockResolvedValue(undefined);
    unreadCountMock.mockResolvedValue({ unread_count: 2 });
  });

  it("redirects to /login when session restoration via refresh fails", async () => {
    getAccessTokenMock.mockReturnValue(null);
    refreshMock.mockResolvedValue(null);

    render(
      <ProtectedLayout>
        <div>Secret Dashboard</div>
      </ProtectedLayout>,
    );

    expect(screen.getByText(/Loading your LifeOS workspace/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/login");
    });
    expect(clearAuthSessionMock).toHaveBeenCalled();
    expect(screen.queryByText("Secret Dashboard")).not.toBeInTheDocument();
  });

  it("restores session via refresh and renders children when authenticated", async () => {
    getAccessTokenMock.mockReturnValue(null);
    refreshMock.mockResolvedValue({ access_token: "restored-token" });
    getMeMock.mockResolvedValue({
      id: "00000000-0000-0000-0000-000000000001",
      email: "aarav@example.com",
      full_name: "Aarav Sharma",
      avatar_url: null,
      role: "user",
      email_verified: true,
      created_at: "2026-12-12T00:00:00Z",
      preferences: {
        currency_code: "INR",
        locale: "en-IN",
        timezone: "Asia/Kolkata",
        date_format: "DD/MM/YYYY",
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
    });

    render(
      <ProtectedLayout>
        <div>Secret Dashboard</div>
      </ProtectedLayout>,
    );

    await waitFor(() => {
      expect(screen.getByText("Secret Dashboard")).toBeInTheDocument();
    });
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Aarav Sharma")).toBeInTheDocument();
    expect(screen.getByText(/INR · Asia\/Kolkata/i)).toBeInTheDocument();

    const signOutButtons = screen.getAllByRole("button", { name: /Sign out/i });
    expect(signOutButtons.length).toBeGreaterThan(0);
    fireEvent.click(signOutButtons[0]!);
    await waitFor(() => {
      expect(logoutMock).toHaveBeenCalled();
      expect(replaceMock).toHaveBeenCalledWith("/login");
    });
  });

  it("displays an error state with retry button when profile API fails", async () => {
    getAccessTokenMock.mockReturnValue("valid-token");
    getMeMock.mockRejectedValue(new Error("Backend unreachable"));

    render(
      <ProtectedLayout>
        <div>Secret Dashboard</div>
      </ProtectedLayout>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Could not connect to LifeOS/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Backend unreachable/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retry/i })).toBeInTheDocument();
  });

  it("refreshes the header unread badge when lifeos:notifications-updated fires", async () => {
    getAccessTokenMock.mockReturnValue("valid-token");
    getMeMock.mockResolvedValue({
      id: "00000000-0000-0000-0000-000000000001",
      email: "aarav@example.com",
      full_name: "Aarav Sharma",
      avatar_url: null,
      role: "user",
      email_verified: true,
      created_at: "2026-12-12T00:00:00Z",
      preferences: {
        currency_code: "INR",
        locale: "en-IN",
        timezone: "Asia/Kolkata",
        date_format: "DD/MM/YYYY",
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
    });
    unreadCountMock
      .mockResolvedValueOnce({ unread_count: 2 })
      .mockResolvedValueOnce({ unread_count: 1 });

    render(
      <ProtectedLayout>
        <div>Notifications Workspace</div>
      </ProtectedLayout>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Notifications (2 unread)")).toBeInTheDocument();
    });

    window.dispatchEvent(new CustomEvent("lifeos:notifications-updated"));

    await waitFor(() => {
      expect(screen.getByLabelText("Notifications (1 unread)")).toBeInTheDocument();
    });
  });
});
