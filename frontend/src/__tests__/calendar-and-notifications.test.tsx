import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import CalendarPage from "@/app/(protected)/calendar/page";
import NotificationsPage from "@/app/(protected)/notifications/page";
import SettingsPage from "@/app/(protected)/settings/page";
import OfflinePage from "@/app/offline/page";

const replaceMock = vi.fn();
const feedMock = vi.fn();
const createEventMock = vi.fn();
const listNotifsMock = vi.fn();
const markReadMock = vi.fn();
const markAllReadMock = vi.fn();
const dismissNotifMock = vi.fn();
const getPrefsMock = vi.fn();
const updatePrefsMock = vi.fn();
const exportDataMock = vi.fn();
const downloadExportBlobMock = vi.fn();
const deleteAccountMock = vi.fn();
const changePasswordMock = vi.fn();
const listSubsMock = vi.fn();
const getVapidMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
}));

vi.mock("@/lib/api-client", () => ({
  clearAuthSession: vi.fn(),
  authApi: {
    changePassword: (...args: unknown[]) => changePasswordMock(...args),
  },
  calendarApi: {
    feed: (...args: unknown[]) => feedMock(...args),
  },
  eventsApi: {
    create: (...args: unknown[]) => createEventMock(...args),
    get: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  notificationsApi: {
    list: (...args: unknown[]) => listNotifsMock(...args),
    markRead: (...args: unknown[]) => markReadMock(...args),
    markAllRead: (...args: unknown[]) => markAllReadMock(...args),
    dismiss: (...args: unknown[]) => dismissNotifMock(...args),
  },
  settingsApi: {
    getPreferences: (...args: unknown[]) => getPrefsMock(...args),
    updatePreferences: (...args: unknown[]) => updatePrefsMock(...args),
    exportData: (...args: unknown[]) => exportDataMock(...args),
    downloadExportBlob: (...args: unknown[]) => downloadExportBlobMock(...args),
    deleteAccount: (...args: unknown[]) => deleteAccountMock(...args),
  },
  pushSubscriptionsApi: {
    list: (...args: unknown[]) => listSubsMock(...args),
    getVapidPublicKey: (...args: unknown[]) => getVapidMock(...args),
    register: vi.fn(),
    delete: vi.fn(),
  },
}));

describe("Phase 4 & 5 Frontend: Calendar, Notifications, Settings, Privacy, Offline", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders unified calendar feed and creates a new event", async () => {
    feedMock.mockResolvedValue({
      timezone: "Asia/Kolkata",
      start: "2026-12-01",
      end: "2026-12-31",
      items: [
        {
          id: "bill:b1",
          item_type: "bill",
          title: "Broadband (INR 999.00)",
          description: "telecom",
          starts_at: "2026-12-15T03:30:00Z",
          ends_at: null,
          all_day: true,
          status: "upcoming",
          resource_id: "b1",
          action_url: "/bills",
        },
      ],
      total: 1,
      limit: 200,
      offset: 0,
    });
    createEventMock.mockResolvedValue({ id: "ev1", title: "Dentist" });

    render(<CalendarPage />);

    await waitFor(() => {
      expect(screen.getByText("Broadband (INR 999.00)")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /New Event/i }));
    fireEvent.change(screen.getByLabelText("Event Title"), {
      target: { value: "Dentist" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create Event/i }));

    await waitFor(() => {
      expect(createEventMock).toHaveBeenCalled();
    });
  });

  it("renders notifications center and supports mark read & dismiss", async () => {
    const sampleNotif = {
      id: "n1",
      user_id: "u1",
      reminder_id: null,
      title: "Upcoming bill: Airtel",
      body: "INR 999.00 due soon.",
      notification_type: "bill_due",
      resource_type: "bill",
      resource_id: "b1",
      action_url: "/bills",
      status: "unread",
      in_app_status: "delivered",
      email_status: "sent",
      push_status: "disabled",
      read_at: null,
      created_at: "2026-12-12T00:00:00Z",
    };
    listNotifsMock.mockResolvedValue({
      items: [sampleNotif],
      total: 1,
      limit: 100,
      offset: 0,
    });
    markReadMock.mockResolvedValue({ ...sampleNotif, status: "read" });
    dismissNotifMock.mockResolvedValue(undefined);

    render(<NotificationsPage />);

    await waitFor(() => {
      expect(screen.getByText("Upcoming bill: Airtel")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Mark Upcoming bill: Airtel read/i }));
    await waitFor(() => {
      expect(markReadMock).toHaveBeenCalledWith("n1");
    });

    fireEvent.click(screen.getByRole("button", { name: /Dismiss Upcoming bill: Airtel/i }));
    await waitFor(() => {
      expect(dismissNotifMock).toHaveBeenCalledWith("n1");
    });
  });

  it("renders settings, saves preferences, supports export & account deletion modal", async () => {
    const basePrefs = {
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
    };
    getPrefsMock.mockResolvedValue(basePrefs);
    listSubsMock.mockResolvedValue([]);
    getVapidMock.mockResolvedValue({ configured: false, public_key: null });
    updatePrefsMock.mockResolvedValue({ ...basePrefs, bill_lead_days: 5 });
    exportDataMock.mockResolvedValue({
      export_id: "exp1",
      format: "json",
      download_url: "/api/v1/settings/exports/exp1?format=json&expires=999&sig=abc",
      expires_in: 300,
      record_counts: { bills: 1 },
    });
    downloadExportBlobMock.mockResolvedValue(new Blob(["{}"], { type: "application/json" }));
    deleteAccountMock.mockResolvedValue(undefined);

    if (!URL.createObjectURL) {
      Object.defineProperty(URL, "createObjectURL", {
        writable: true,
        value: vi.fn(() => "blob:mock"),
      });
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, "revokeObjectURL", {
        writable: true,
        value: vi.fn(),
      });
    }

    render(<SettingsPage />);

    await waitFor(() => {
      expect(screen.getByLabelText(/Bill Lead Time/i)).toHaveValue(3);
    });

    fireEvent.change(screen.getByLabelText(/Bill Lead Time/i), {
      target: { value: "5" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Preferences/i }));

    await waitFor(() => {
      expect(updatePrefsMock).toHaveBeenCalled();
    });
    expect(screen.getByText(/Preferences saved/i)).toBeInTheDocument();

    // Test Data Export
    fireEvent.click(screen.getByRole("button", { name: /Export JSON Only/i }));
    await waitFor(() => {
      expect(exportDataMock).toHaveBeenCalledWith("json");
    });

    // Test Browser Push unsupported message
    fireEvent.click(screen.getByRole("button", { name: /Enable Browser Push/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Web Push notifications are not supported in this browser/i),
      ).toBeInTheDocument();
    });

    // Test Account Deletion confirmation + password flow
    fireEvent.click(screen.getByRole("button", { name: /Delete Account/i }));
    fireEvent.change(screen.getByLabelText("Account password"), {
      target: { value: "CurrentPassword1!" },
    });
    fireEvent.change(screen.getByLabelText("Confirmation phrase"), {
      target: { value: "DELETE MY ACCOUNT" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Permanently Delete/i }));

    await waitFor(() => {
      expect(deleteAccountMock).toHaveBeenCalledWith(
        "DELETE MY ACCOUNT",
        "CurrentPassword1!",
      );
      expect(replaceMock).toHaveBeenCalledWith("/login");
    });
  });

  it("renders offline fallback page", () => {
    render(<OfflinePage />);
    expect(screen.getByRole("heading", { name: /You are offline/i })).toBeInTheDocument();
  });
});
