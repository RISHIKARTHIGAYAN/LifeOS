import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import CalendarPage from "@/app/(protected)/calendar/page";
import { UserProfileProvider } from "@/components/layout/UserProfileContext";
import { formatDateStr } from "@/components/calendar/calendarUtils";
import { toLocalDateInputValue } from "@/lib/format";
import type { UserProfile } from "@/types/auth";

const feedMock = vi.fn();
const getEventMock = vi.fn();
const createEventMock = vi.fn();
const updateEventMock = vi.fn();
const deleteEventMock = vi.fn();

vi.mock("@/lib/api-client", () => ({
  calendarApi: {
    feed: (...args: unknown[]) => feedMock(...args),
  },
  eventsApi: {
    get: (...args: unknown[]) => getEventMock(...args),
    create: (...args: unknown[]) => createEventMock(...args),
    update: (...args: unknown[]) => updateEventMock(...args),
    delete: (...args: unknown[]) => deleteEventMock(...args),
  },
}));

const todayLocalKey = toLocalDateInputValue(new Date().toISOString(), "Asia/Kolkata");

const timedEventItem = {
  id: "event:e1",
  item_type: "event" as const,
  title: "Dentist Checkup",
  description: "Indiranagar Clinic",
  starts_at: `${todayLocalKey}T04:00:00Z`, // 09:30 AM IST
  ends_at: `${todayLocalKey}T05:00:00Z`,
  all_day: false,
  status: "health",
  resource_id: "e1",
  action_url: "/calendar?eventId=e1",
};

const allDayBillItem = {
  id: "bill:b1",
  item_type: "bill" as const,
  title: "Broadband (INR 999.00)",
  description: "ACT Fibernet",
  starts_at: `${todayLocalKey}T03:30:00Z`,
  ends_at: null,
  all_day: true,
  status: "upcoming",
  resource_id: "b1",
  action_url: "/bills",
};

describe("CalendarPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads feed, shows loading & error retry states, highlights today, and filters item types", async () => {
    feedMock.mockRejectedValueOnce(new Error("Calendar service offline"));
    feedMock.mockResolvedValue({
      timezone: "Asia/Kolkata",
      start: "2026-12-01",
      end: "2026-12-31",
      items: [timedEventItem, allDayBillItem],
      total: 2,
      limit: 200,
      offset: 0,
    });

    const { container } = render(<CalendarPage />);
    expect(screen.getByText("Loading calendar...")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Calendar service offline")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText("Dentist Checkup")).toBeInTheDocument();
    });
    expect(screen.getByText("Broadband (INR 999.00)")).toBeInTheDocument();

    // Today's cell highlighted
    expect(container.querySelector('[data-today="true"]')).toBeInTheDocument();

    // Type filter chip toggles aria-pressed and passes item_types to feed
    const billChip = screen.getByRole("button", { name: /^bill$/i });
    expect(billChip).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(billChip);
    expect(billChip).toHaveAttribute("aria-pressed", "false");

    await waitFor(() => {
      expect(feedMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          item_types: ["event", "task", "reminder", "document"],
        }),
      );
    });
  });

  it("supports Month, Week, Day, and Agenda views with Previous/Next and Today navigation", async () => {
    feedMock.mockResolvedValue({
      timezone: "Asia/Kolkata",
      start: todayLocalKey,
      end: todayLocalKey,
      items: [timedEventItem, allDayBillItem],
      total: 2,
      limit: 200,
      offset: 0,
    });

    render(<CalendarPage />);
    await waitFor(() => {
      expect(screen.getByText("Dentist Checkup")).toBeInTheDocument();
    });

    // Month Prev/Next
    const firstCallRange = feedMock.mock.calls[0]?.[0];
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    await waitFor(() => {
      expect(feedMock.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
    const nextMonthCall = feedMock.mock.calls.at(-1)?.[0];
    expect(nextMonthCall.start).not.toBe(firstCallRange.start);

    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    await waitFor(() => {
      expect(feedMock.mock.calls.at(-1)?.[0].start).toBe(firstCallRange.start);
    });

    // Switch to Week view
    const weekTab = screen.getByRole("tab", { name: /^week$/i });
    fireEvent.click(weekTab);
    expect(weekTab).toHaveAttribute("aria-selected", "true");
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Previous week" })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));

    // Switch to Day view (shows All-day and Timed Schedule sections)
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    const dayTab = screen.getByRole("tab", { name: /^day$/i });
    fireEvent.click(dayTab);
    expect(dayTab).toHaveAttribute("aria-selected", "true");
    await waitFor(() => {
      expect(screen.getByText(/All-day \(1\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Timed Schedule \(1\)/i)).toBeInTheDocument();
    });

    // Switch to Agenda view, and verify empty state when empty
    feedMock.mockResolvedValueOnce({
      timezone: "Asia/Kolkata",
      start: "2026-12-01",
      end: "2026-12-31",
      items: [],
      total: 0,
      limit: 200,
      offset: 0,
    });
    const agendaTab = screen.getByRole("tab", { name: /^agenda$/i });
    fireEvent.click(agendaTab);
    await waitFor(() => {
      expect(screen.getByText("No items in this month")).toBeInTheDocument();
    });
  });

  it("creates events with all-day toggle, reminder presets, and validates fields", async () => {
    feedMock.mockResolvedValue({
      timezone: "Asia/Kolkata",
      start: "2026-12-01",
      end: "2026-12-31",
      items: [],
      total: 0,
      limit: 200,
      offset: 0,
    });
    createEventMock.mockResolvedValue({ id: "e-new", title: "Passport Renewal" });

    render(<CalendarPage />);
    await waitFor(() => {
      expect(feedMock).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", { name: /New Event/i }));
    const dialog = screen.getByRole("dialog");

    // Validation errors: empty title, end before start, invalid reminder > 10080
    fireEvent.change(within(dialog).getByLabelText(/Start Date/i), {
      target: { value: "2026-12-20" },
    });
    fireEvent.change(within(dialog).getByLabelText(/End Date/i), {
      target: { value: "2026-12-19" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Notify Before/i), {
      target: { value: "20000" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /Create Event/i }));

    expect(within(dialog).getByText("Event title is required.")).toBeInTheDocument();
    expect(
      within(dialog).getAllByText(/End date\/time cannot be earlier/i).length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      within(dialog).getAllByText(/Reminder must be between 0 and 10,080 minutes/i)
        .length,
    ).toBeGreaterThanOrEqual(1);
    expect(createEventMock).not.toHaveBeenCalled();

    // Fix fields, toggle all-day, and select 15m reminder preset
    fireEvent.change(within(dialog).getByLabelText(/Event Title/i), {
      target: { value: "Passport Renewal" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Category/i), {
      target: { value: "renewal" },
    });
    fireEvent.click(within(dialog).getByLabelText(/All-day event/i));
    expect(within(dialog).queryByLabelText(/Start Time/i)).not.toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText(/End Date/i), {
      target: { value: "2026-12-20" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "15m" }));
    fireEvent.click(within(dialog).getByRole("button", { name: /Create Event/i }));

    await waitFor(() => {
      expect(createEventMock).toHaveBeenCalledWith({
        title: "Passport Renewal",
        description: null,
        event_type: "renewal",
        starts_at: "2026-12-20T00:00:00",
        ends_at: "2026-12-20T23:59:59",
        all_day: true,
        location: null,
        reminder_minutes_before: 15,
      });
    });
  });

  it("opens item details, edits preserving reminder configuration, deletes with confirmation, and handles Escape key", async () => {
    feedMock.mockResolvedValue({
      timezone: "Asia/Kolkata",
      start: "2026-12-01",
      end: "2026-12-31",
      items: [timedEventItem],
      total: 1,
      limit: 200,
      offset: 0,
    });
    getEventMock.mockResolvedValue({
      id: "e1",
      user_id: "u1",
      document_id: null,
      title: "Dentist Checkup",
      description: "Routine cleaning",
      event_type: "health",
      starts_at: "2026-12-15T04:00:00Z",
      ends_at: "2026-12-15T05:00:00Z",
      all_day: false,
      location: "Indiranagar Clinic",
      reminder_minutes_before: 0,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    });
    updateEventMock.mockResolvedValue({ id: "e1" });
    deleteEventMock.mockResolvedValue(undefined);

    render(<CalendarPage />);
    await waitFor(() => {
      expect(screen.getByText("Dentist Checkup")).toBeInTheDocument();
    });

    // Open detail modal and close with Escape
    fireEvent.click(screen.getByRole("button", { name: /Dentist Checkup/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Open detail modal again -> Edit -> preserves reminder_minutes_before: 0
    fireEvent.click(screen.getByRole("button", { name: /Dentist Checkup/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Edit$/i }));

    await waitFor(() => {
      expect(getEventMock).toHaveBeenCalledWith("e1");
    });

    const editDialog = screen.getByRole("dialog");
    expect(within(editDialog).getByLabelText(/Notify Before/i)).toHaveValue(0);

    fireEvent.change(within(editDialog).getByLabelText(/Event Title/i), {
      target: { value: "Dentist Follow-up" },
    });
    fireEvent.click(within(editDialog).getByRole("button", { name: /Save Changes/i }));

    await waitFor(() => {
      expect(updateEventMock).toHaveBeenCalledWith(
        "e1",
        expect.objectContaining({
          title: "Dentist Follow-up",
          reminder_minutes_before: 0,
        }),
      );
    });

    // Open detail modal and delete with inline confirmation
    fireEvent.click(screen.getByRole("button", { name: /Dentist Checkup/i }));
    const detailDialog = screen.getByRole("dialog");
    fireEvent.click(within(detailDialog).getByRole("button", { name: /^Delete$/i }));
    fireEvent.click(
      within(detailDialog).getByRole("button", { name: /Confirm Delete/i }),
    );

    await waitFor(() => {
      expect(deleteEventMock).toHaveBeenCalledWith("e1");
    });
  });

  it("formats dates and times using user timezone and locale preferences", async () => {
    const usProfile: UserProfile = {
      id: "u1",
      email: "alex@example.com",
      full_name: "Alex",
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

    const nyDay = formatDateStr(new Date());
    feedMock.mockResolvedValue({
      timezone: "America/New_York",
      start: nyDay,
      end: nyDay,
      items: [
        {
          id: "event:ny1",
          item_type: "event",
          title: "NY Lunch",
          description: null,
          starts_at: `${nyDay}T17:30:00Z`, // 12:30 PM EST in America/New_York
          ends_at: null,
          all_day: false,
          status: "work",
          resource_id: "ny1",
          action_url: "/calendar?eventId=ny1",
        },
      ],
      total: 1,
      limit: 200,
      offset: 0,
    });

    render(
      <UserProfileProvider profile={usProfile}>
        <CalendarPage />
      </UserProfileProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("NY Lunch")).toBeInTheDocument();
    });
    expect(screen.getByText(/12:30 PM/i)).toBeInTheDocument();
  });
});
