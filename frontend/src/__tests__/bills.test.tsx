import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import BillsPage from "@/app/(protected)/bills/page";
import { UserProfileProvider } from "@/components/layout/UserProfileContext";
import type { UserProfile } from "@/types/auth";

const listBillsMock = vi.fn();
const summaryMock = vi.fn();
const createBillMock = vi.fn();
const updateBillMock = vi.fn();
const deleteBillMock = vi.fn();
const logPaymentMock = vi.fn();
const listPaymentsMock = vi.fn();

vi.mock("@/lib/api-client", () => ({
  billsApi: {
    list: (...args: unknown[]) => listBillsMock(...args),
    summary: (...args: unknown[]) => summaryMock(...args),
    create: (...args: unknown[]) => createBillMock(...args),
    update: (...args: unknown[]) => updateBillMock(...args),
    delete: (...args: unknown[]) => deleteBillMock(...args),
    logPayment: (...args: unknown[]) => logPaymentMock(...args),
    listPayments: (...args: unknown[]) => listPaymentsMock(...args),
  },
}));

const sampleBill = {
  id: "b1",
  user_id: "u1",
  document_id: null,
  title: "BESCOM Electricity",
  vendor_name: "BESCOM",
  category: "utilities",
  amount: "1420.50",
  currency_code: "INR",
  billing_cycle: "monthly" as const,
  due_date: "2026-12-20",
  next_due_date: "2026-12-20",
  effective_due_date: "2026-12-20",
  auto_pay: false,
  status: "upcoming" as const,
  effective_status: "upcoming" as const,
  notes: null,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
};

const dueSoonBill = {
  id: "b2",
  user_id: "u1",
  document_id: null,
  title: "Cloud Storage Pro",
  vendor_name: "CloudCo",
  category: "subscription",
  amount: "500.00",
  currency_code: "INR",
  billing_cycle: "monthly" as const,
  due_date: "2026-12-14",
  next_due_date: "2026-12-14",
  effective_due_date: "2026-12-14",
  auto_pay: true,
  status: "due_soon" as const,
  effective_status: "due_soon" as const,
  notes: "Annual backup plan",
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
};

const overdueBill = {
  id: "b3",
  user_id: "u1",
  document_id: null,
  title: "Fiber Broadband",
  vendor_name: "ACT",
  category: "telecom",
  amount: "999.00",
  currency_code: "INR",
  billing_cycle: "monthly" as const,
  due_date: "2026-12-05",
  next_due_date: "2026-12-05",
  effective_due_date: "2026-12-05",
  auto_pay: false,
  status: "overdue" as const,
  effective_status: "overdue" as const,
  notes: null,
  created_at: "2026-11-20T00:00:00Z",
  updated_at: "2026-12-05T00:00:00Z",
};

const paidOneTimeBill = {
  id: "b4",
  user_id: "u1",
  document_id: null,
  title: "Annual Health Checkup",
  vendor_name: "Apollo",
  category: "other",
  amount: "2500.00",
  currency_code: "INR",
  billing_cycle: "one_time" as const,
  due_date: "2026-12-01",
  next_due_date: null,
  effective_due_date: "2026-12-01",
  auto_pay: false,
  status: "paid" as const,
  effective_status: "paid" as const,
  notes: null,
  created_at: "2026-11-25T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
};

describe("BillsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders loading state, financial summary cards, bill list, and error retry", async () => {
    listBillsMock.mockRejectedValueOnce(new Error("API unavailable"));
    summaryMock.mockRejectedValueOnce(new Error("API unavailable"));

    listBillsMock.mockResolvedValueOnce({
      items: [sampleBill, dueSoonBill, overdueBill, paidOneTimeBill],
      total: 4,
      limit: 100,
      offset: 0,
    });
    summaryMock.mockResolvedValueOnce({
      upcoming_totals_by_currency: { INR: "1920.50" },
      overdue_totals_by_currency: { INR: "999.00" },
      upcoming_count: 2,
      overdue_count: 1,
    });

    render(<BillsPage />);

    expect(screen.getByText("Loading bills...")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("API unavailable")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText("BESCOM Electricity")).toBeInTheDocument();
    });

    // Financial summary KPIs
    const kpiRegion = screen.getByRole("region", { name: /Bills financial summary/i });
    expect(within(kpiRegion).getByText(/Upcoming \(Next 30 Days\)/i)).toBeInTheDocument();
    expect(within(kpiRegion).getByText(/2 upcoming bills/i)).toBeInTheDocument();
    expect(within(kpiRegion).getByText(/1 bill due soon/i)).toBeInTheDocument();
    expect(within(kpiRegion).getByText(/1 overdue bill/i)).toBeInTheDocument();
    expect(within(kpiRegion).getByText(/₹500\.00/)).toBeInTheDocument();
    expect(within(kpiRegion).getByText(/₹1,920\.50/)).toBeInTheDocument();

    // Auto-pay badge & distinct status labels
    expect(screen.getByText("Auto-pay")).toBeInTheDocument();
    expect(screen.getByText(/4 bills/i)).toBeInTheDocument();
    // One-time paid bill should not show Mark as Paid button
    expect(screen.getAllByRole("button", { name: /Mark as Paid/i })).toHaveLength(3);
  });

  it("renders empty state when no bills exist and formats user currency/locale", async () => {
    const usdProfile: UserProfile = {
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

    listBillsMock.mockResolvedValue({
      items: [],
      total: 0,
      limit: 100,
      offset: 0,
    });
    summaryMock.mockResolvedValue({
      upcoming_totals_by_currency: {},
      overdue_totals_by_currency: {},
      upcoming_count: 0,
      overdue_count: 0,
    });

    render(
      <UserProfileProvider profile={usdProfile}>
        <BillsPage />
      </UserProfileProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("No bills recorded yet")).toBeInTheDocument();
    });

    const kpiRegion = screen.getByRole("region", { name: /Bills financial summary/i });
    expect(within(kpiRegion).getAllByText("$0.00")).toHaveLength(3);
  });

  it("creates, edits, and deletes bills while preserving payload contracts", async () => {
    listBillsMock.mockResolvedValue({
      items: [sampleBill],
      total: 1,
      limit: 100,
      offset: 0,
    });
    summaryMock.mockResolvedValue({
      upcoming_totals_by_currency: { INR: "1420.50" },
      overdue_totals_by_currency: {},
      upcoming_count: 1,
      overdue_count: 0,
    });
    createBillMock.mockResolvedValue({
      ...sampleBill,
      id: "b-new",
      title: "Streaming Bundle",
      vendor_name: "StreamCo",
      category: "subscription",
      amount: "499.00",
      auto_pay: true,
    });
    updateBillMock.mockResolvedValue({
      ...sampleBill,
      title: "BESCOM Electricity (Home)",
      amount: "1500.00",
    });
    deleteBillMock.mockResolvedValue(undefined);

    render(<BillsPage />);
    await waitFor(() => {
      expect(screen.getByText("BESCOM Electricity")).toBeInTheDocument();
    });

    // Create bill
    fireEvent.click(screen.getByRole("button", { name: /Add Bill/i }));
    const createDialog = screen.getByRole("dialog");

    fireEvent.change(within(createDialog).getByLabelText(/Bill Title/i), {
      target: { value: "Streaming Bundle" },
    });
    fireEvent.change(within(createDialog).getByLabelText(/Vendor/i), {
      target: { value: "StreamCo" },
    });
    fireEvent.change(within(createDialog).getByLabelText(/Category/i), {
      target: { value: "subscription" },
    });
    fireEvent.change(within(createDialog).getByLabelText(/^Amount/i), {
      target: { value: "499.00" },
    });
    fireEvent.change(within(createDialog).getByLabelText(/Billing Frequency/i), {
      target: { value: "monthly" },
    });
    fireEvent.change(within(createDialog).getByLabelText(/Due Date/i), {
      target: { value: "2026-12-28" },
    });
    fireEvent.click(within(createDialog).getByLabelText(/Auto-pay is enabled/i));
    fireEvent.change(within(createDialog).getByLabelText(/Notes/i), {
      target: { value: "Family plan" },
    });
    fireEvent.click(within(createDialog).getByRole("button", { name: /Create Bill/i }));

    await waitFor(() => {
      expect(createBillMock).toHaveBeenCalledWith({
        title: "Streaming Bundle",
        vendor_name: "StreamCo",
        category: "subscription",
        amount: "499.00",
        currency_code: "INR",
        billing_cycle: "monthly",
        due_date: "2026-12-28",
        auto_pay: true,
        notes: "Family plan",
      });
    });

    // Edit bill
    fireEvent.click(screen.getByRole("button", { name: /Edit BESCOM Electricity/i }));
    const editDialog = screen.getByRole("dialog");
    expect(within(editDialog).getByText("Edit Bill")).toBeInTheDocument();

    fireEvent.change(within(editDialog).getByLabelText(/Bill Title/i), {
      target: { value: "BESCOM Electricity (Home)" },
    });
    fireEvent.change(within(editDialog).getByLabelText(/^Amount/i), {
      target: { value: "1500.00" },
    });
    fireEvent.click(within(editDialog).getByRole("button", { name: /Save Changes/i }));

    await waitFor(() => {
      expect(updateBillMock).toHaveBeenCalledWith(
        "b1",
        expect.objectContaining({
          title: "BESCOM Electricity (Home)",
          amount: "1500.00",
        }),
      );
    });

    // Delete bill
    fireEvent.click(screen.getByRole("button", { name: /Delete BESCOM Electricity/i }));
    await waitFor(() => {
      expect(deleteBillMock).toHaveBeenCalledWith("b1");
    });
  });

  it("renders bills summary, records payment, and displays payment history", async () => {
    listBillsMock.mockResolvedValue({
      items: [sampleBill],
      total: 1,
      limit: 100,
      offset: 0,
    });
    summaryMock.mockResolvedValue({
      upcoming_totals_by_currency: { INR: "1420.50" },
      overdue_totals_by_currency: {},
      upcoming_count: 1,
      overdue_count: 0,
    });
    logPaymentMock.mockResolvedValue({
      bill: { ...sampleBill, next_due_date: "2027-01-20", effective_due_date: "2027-01-20" },
      payment: {
        id: "p1",
        bill_id: "b1",
        user_id: "u1",
        document_id: null,
        amount: "1420.50",
        currency_code: "INR",
        paid_at: "2026-12-12T12:00:00Z",
        payment_method: "UPI",
        reference_note: "GPay-123",
        created_at: "2026-12-12T12:00:00Z",
      },
    });
    listPaymentsMock.mockResolvedValue({
      items: [
        {
          id: "p1",
          bill_id: "b1",
          user_id: "u1",
          document_id: null,
          amount: "1420.50",
          currency_code: "INR",
          paid_at: "2026-12-12T12:00:00Z",
          payment_method: "UPI",
          reference_note: "GPay-123",
          created_at: "2026-12-12T12:00:00Z",
        },
      ],
      total: 1,
      limit: 50,
      offset: 0,
    });

    render(<BillsPage />);

    await waitFor(() => {
      expect(screen.getByText("BESCOM Electricity")).toBeInTheDocument();
    });

    // Open Mark as Paid modal and confirm with defaults
    fireEvent.click(screen.getByRole("button", { name: /Mark as Paid/i }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm Payment/i }));

    await waitFor(() => {
      expect(logPaymentMock).toHaveBeenCalledWith("b1", {
        amount: "1420.50",
        currency_code: "INR",
        payment_method: "UPI",
        reference_note: null,
      });
    });

    // Expand payment history and collapse
    const historyBtn = screen.getByRole("button", { name: /History/i });
    fireEvent.click(historyBtn);
    await waitFor(() => {
      expect(screen.getByText(/GPay-123/)).toBeInTheDocument();
    });
    expect(historyBtn).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(historyBtn);
    expect(historyBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(/GPay-123/)).not.toBeInTheDocument();
  });

  it("supports custom payment date and method preset when recording payment", async () => {
    listBillsMock.mockResolvedValue({
      items: [sampleBill],
      total: 1,
      limit: 100,
      offset: 0,
    });
    summaryMock.mockResolvedValue({
      upcoming_totals_by_currency: { INR: "1420.50" },
      overdue_totals_by_currency: {},
      upcoming_count: 1,
      overdue_count: 0,
    });
    logPaymentMock.mockResolvedValue({
      bill: sampleBill,
      payment: {
        id: "p2",
        bill_id: "b1",
        user_id: "u1",
        document_id: null,
        amount: "1400.00",
        currency_code: "INR",
        paid_at: "2026-12-11T12:00:00Z",
        payment_method: "Card",
        reference_note: "HDFC-8899",
        created_at: "2026-12-11T12:00:00Z",
      },
    });

    render(<BillsPage />);
    await waitFor(() => {
      expect(screen.getByText("BESCOM Electricity")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Mark as Paid/i }));
    const payDialog = screen.getByRole("dialog");

    fireEvent.change(within(payDialog).getByLabelText(/Amount Paid/i), {
      target: { value: "1400.00" },
    });
    fireEvent.change(within(payDialog).getByLabelText(/Payment Date/i), {
      target: { value: "2026-12-11" },
    });
    fireEvent.click(within(payDialog).getByRole("button", { name: "Card" }));
    fireEvent.change(within(payDialog).getByLabelText(/Reference Note/i), {
      target: { value: "HDFC-8899" },
    });
    fireEvent.click(within(payDialog).getByRole("button", { name: /Confirm Payment/i }));

    await waitFor(() => {
      expect(logPaymentMock).toHaveBeenCalledWith("b1", {
        amount: "1400.00",
        currency_code: "INR",
        paid_at: "2026-12-11T12:00:00Z",
        payment_method: "Card",
        reference_note: "HDFC-8899",
      });
    });
  });

  it("shows validation errors in BillModal and RecordPaymentModal", async () => {
    listBillsMock.mockResolvedValue({
      items: [sampleBill],
      total: 1,
      limit: 100,
      offset: 0,
    });
    summaryMock.mockResolvedValue({
      upcoming_totals_by_currency: { INR: "1420.50" },
      overdue_totals_by_currency: {},
      upcoming_count: 1,
      overdue_count: 0,
    });

    render(<BillsPage />);
    await waitFor(() => {
      expect(screen.getByText("BESCOM Electricity")).toBeInTheDocument();
    });

    // Bill Modal validation
    fireEvent.click(screen.getByRole("button", { name: /Add Bill/i }));
    const billDialog = screen.getByRole("dialog");
    fireEvent.change(within(billDialog).getByLabelText(/^Amount/i), {
      target: { value: "-5" },
    });
    fireEvent.change(within(billDialog).getByLabelText(/Currency/i), {
      target: { value: "12" },
    });
    fireEvent.click(within(billDialog).getByRole("button", { name: /Create Bill/i }));

    expect(within(billDialog).getByText("Bill title is required.")).toBeInTheDocument();
    expect(within(billDialog).getByText("Due date is required.")).toBeInTheDocument();
    expect(within(billDialog).getByText("Use a 3-letter ISO currency code.")).toBeInTheDocument();
    expect(
      within(billDialog).getAllByText(/Enter a valid positive amount/i).length,
    ).toBeGreaterThanOrEqual(1);
    expect(createBillMock).not.toHaveBeenCalled();

    fireEvent.click(within(billDialog).getByRole("button", { name: /Cancel/i }));

    // Payment Modal validation
    fireEvent.click(screen.getByRole("button", { name: /Mark as Paid/i }));
    const payDialog = screen.getByRole("dialog");
    fireEvent.change(within(payDialog).getByLabelText(/Amount Paid/i), {
      target: { value: "0" },
    });
    fireEvent.click(within(payDialog).getByRole("button", { name: /Confirm Payment/i }));
    expect(
      within(payDialog).getAllByText(/Enter a valid positive payment amount/i).length,
    ).toBeGreaterThanOrEqual(1);
    expect(logPaymentMock).not.toHaveBeenCalled();
  });

  it("supports status/frequency filters and client-side search", async () => {
    listBillsMock.mockResolvedValue({
      items: [sampleBill, dueSoonBill],
      total: 2,
      limit: 100,
      offset: 0,
    });
    summaryMock.mockResolvedValue({
      upcoming_totals_by_currency: { INR: "1920.50" },
      overdue_totals_by_currency: {},
      upcoming_count: 2,
      overdue_count: 0,
    });

    render(<BillsPage />);
    await waitFor(() => {
      expect(screen.getByText("BESCOM Electricity")).toBeInTheDocument();
    });

    // Search filter
    fireEvent.change(screen.getByLabelText("Search bills"), {
      target: { value: "Cloud" },
    });
    expect(screen.getByText("Cloud Storage Pro")).toBeInTheDocument();
    expect(screen.queryByText("BESCOM Electricity")).not.toBeInTheDocument();

    // Status & frequency filters call billsApi.list
    fireEvent.change(screen.getByLabelText("Filter bills by status"), {
      target: { value: "due_soon" },
    });
    fireEvent.change(screen.getByLabelText("Filter bills by frequency"), {
      target: { value: "monthly" },
    });

    await waitFor(() => {
      expect(listBillsMock).toHaveBeenLastCalledWith({
        status: "due_soon",
        billing_cycle: "monthly",
        limit: 100,
      });
    });

    // Clear filters
    fireEvent.click(screen.getByRole("button", { name: /Clear filters/i }));
    await waitFor(() => {
      expect(listBillsMock).toHaveBeenLastCalledWith({
        status: undefined,
        billing_cycle: undefined,
        limit: 100,
      });
    });
  });
});
