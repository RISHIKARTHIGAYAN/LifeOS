import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import DashboardPage from "@/app/(protected)/dashboard/page";
import { UserProfileProvider } from "@/components/layout/UserProfileContext";

const getSummaryMock = vi.fn();

vi.mock("@/lib/api-client", () => ({
  dashboardApi: {
    getSummary: (...args: unknown[]) => getSummaryMock(...args),
  },
}));

const mockProfile = {
  id: "u1",
  email: "aarav@example.com",
  full_name: "Aarav",
  avatar_url: null,
  role: "user",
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
};

describe("DashboardPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows loading state then renders dashboard summary from API", async () => {
    getSummaryMock.mockResolvedValue({
      timezone: "Asia/Kolkata",
      currency_code: "INR",
      attention_today: {
        overdue_bills: [],
        due_today_bills: [],
        overdue_tasks: [
          {
            id: "t1",
            user_id: "u1",
            bill_id: null,
            document_id: null,
            title: "Submit tax proof",
            description: null,
            category: "finance",
            priority: "high",
            status: "pending",
            due_at: "2026-12-10T10:00:00Z",
            has_due_time: false,
            is_overdue: true,
            completed_at: null,
            created_at: "2026-12-09T10:00:00Z",
            updated_at: "2026-12-09T10:00:00Z",
          },
        ],
        due_today_tasks: [],
        overdue_reminders: [],
      },
      due_soon: {
        days_ahead: 7,
        bills: [
          {
            id: "b1",
            user_id: "u1",
            document_id: null,
            title: "Airtel Fiber",
            vendor_name: "Airtel",
            category: "telecom",
            amount: "999.00",
            currency_code: "INR",
            billing_cycle: "monthly",
            due_date: "2026-12-15",
            next_due_date: "2026-12-15",
            effective_due_date: "2026-12-15",
            auto_pay: false,
            status: "due_soon",
            effective_status: "due_soon",
            notes: null,
            created_at: "2026-12-01T00:00:00Z",
            updated_at: "2026-12-01T00:00:00Z",
          },
        ],
        totals_by_currency: { INR: "999.00" },
        overdue_totals_by_currency: {},
      },
      upcoming_responsibilities: {
        upcoming_reminders: [],
        upcoming_tasks: [],
        pending_extractions_count: 0,
      },
      recent_activity: {
        recent_tasks: [],
        recent_bills: [],
        recent_payments: [],
      },
    });

    render(
      <UserProfileProvider profile={mockProfile}>
        <DashboardPage />
      </UserProfileProvider>,
    );

    expect(screen.getByText(/Loading today's overview/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText("Submit tax proof")).toBeInTheDocument();
    });
    expect(screen.getByText("Airtel Fiber")).toBeInTheDocument();
    expect(screen.getAllByText(/999\.00/).length).toBeGreaterThan(0);
  });

  it("renders error banner when dashboard fetch fails", async () => {
    getSummaryMock.mockRejectedValue(new Error("API offline"));

    render(
      <UserProfileProvider profile={mockProfile}>
        <DashboardPage />
      </UserProfileProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("API offline")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /Retry/i })).toBeInTheDocument();
  });
});
