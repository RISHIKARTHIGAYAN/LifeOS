import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { UserProfileProvider } from "@/components/layout/UserProfileContext";
import DocumentDetailPage from "@/app/(protected)/vault/[id]/page";
import VaultPage from "@/app/(protected)/vault/page";
import type { UserProfile } from "@/types/auth";

const replaceMock = vi.fn();
const listDocsMock = vi.fn();
const uploadDocMock = vi.fn();
const getDocMock = vi.fn();
const updateDocMock = vi.fn();
const deleteDocMock = vi.fn();
const getDownloadUrlMock = vi.fn();
const getExtractionMock = vi.fn();
const triggerExtractionMock = vi.fn();
const confirmExtractionMock = vi.fn();
const rejectExtractionMock = vi.fn();
const listTrashMock = vi.fn();
const restoreMock = vi.fn();
const permanentDeleteMock = vi.fn();
const emptyTrashMock = vi.fn();

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "doc-1" }),
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
}));

vi.mock("@/lib/api-client", () => ({
  documentsApi: {
    list: (...args: unknown[]) => listDocsMock(...args),
    upload: (...args: unknown[]) => uploadDocMock(...args),
    get: (...args: unknown[]) => getDocMock(...args),
    getDownloadUrl: (...args: unknown[]) => getDownloadUrlMock(...args),
    getExtraction: (...args: unknown[]) => getExtractionMock(...args),
    triggerExtraction: (...args: unknown[]) => triggerExtractionMock(...args),
    update: (...args: unknown[]) => updateDocMock(...args),
    delete: (...args: unknown[]) => deleteDocMock(...args),
    listTrash: (...args: unknown[]) => listTrashMock(...args),
    restore: (...args: unknown[]) => restoreMock(...args),
    permanentDelete: (...args: unknown[]) => permanentDeleteMock(...args),
    emptyTrash: (...args: unknown[]) => emptyTrashMock(...args),
  },
  extractionsApi: {
    confirm: (...args: unknown[]) => confirmExtractionMock(...args),
    reject: (...args: unknown[]) => rejectExtractionMock(...args),
    update: vi.fn(),
  },
  resolveSignedUrl: (s: { url: string }) => s.url,
}));

function isoDaysFromNow(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

const pendingDoc = {
  id: "doc-1",
  user_id: "u1",
  title: "BESCOM Dec Bill",
  original_filename: "bescom.pdf",
  mime_type: "application/pdf",
  file_size_bytes: 20480,
  sha256_hash: "abc",
  document_type: "bill" as const,
  extraction_status: "pending_review" as const,
  document_date: null,
  expiry_date: isoDaysFromNow(10),
  notes: null,
  created_at: "2026-12-12T00:00:00Z",
  updated_at: "2026-12-12T00:00:00Z",
  latest_extraction: {
    id: "ext-1",
    status: "pending_review" as const,
    overall_confidence: "0.780",
    created_at: "2026-12-12T00:00:00Z",
    reviewed_at: null,
  },
};

const confirmedDoc = {
  id: "doc-2",
  user_id: "u1",
  title: "Car Insurance Policy",
  original_filename: "car-insurance.png",
  mime_type: "image/png",
  file_size_bytes: 150000,
  sha256_hash: "def",
  document_type: "insurance" as const,
  extraction_status: "confirmed" as const,
  document_date: "2026-01-15",
  expiry_date: isoDaysFromNow(120),
  notes: null,
  created_at: "2026-12-10T00:00:00Z",
  updated_at: "2026-12-10T00:00:00Z",
  latest_extraction: null,
};

describe("VaultPage and DocumentDetailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders loading state, summary KPIs, vault documents, expiry formatting, and secure quick download", async () => {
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

    listDocsMock.mockResolvedValue({
      items: [pendingDoc, confirmedDoc],
      total: 2,
      limit: 100,
      offset: 0,
    });
    getDownloadUrlMock.mockResolvedValue({
      url: "https://private.example/signed-doc-1?sig=xyz",
      expires_in: 120,
      storage_backend: "local_dev",
    });
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);

    render(
      <UserProfileProvider profile={usProfile}>
        <VaultPage />
      </UserProfileProvider>,
    );

    expect(screen.getByText("Loading documents...")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("BESCOM Dec Bill")).toBeInTheDocument();
    });
    expect(screen.getByText("Car Insurance Policy")).toBeInTheDocument();

    // Summary cards: 2 total, 1 pending review, 1 expiring within 30 days
    const summaryRegion = screen.getByRole("region", {
      name: /Document vault summary/i,
    });
    expect(within(summaryRegion).getByText("2")).toBeInTheDocument();
    expect(within(summaryRegion).getAllByText("1")).toHaveLength(2);
    expect(
      within(summaryRegion).getByText(/1 expiring within 30 days/i),
    ).toBeInTheDocument();

    // MM/DD/YYYY expiry formatting
    const [expYear, expMonth, expDay] = pendingDoc.expiry_date.split("-");
    expect(
      screen.getByText(new RegExp(`Expires ${expMonth}/${expDay}/${expYear}`)),
    ).toBeInTheDocument();

    // Secure quick download
    fireEvent.click(screen.getByRole("button", { name: /Download BESCOM Dec Bill/i }));
    await waitFor(() => {
      expect(getDownloadUrlMock).toHaveBeenCalledWith("doc-1");
      expect(openSpy).toHaveBeenCalledWith(
        "https://private.example/signed-doc-1?sig=xyz",
        "_blank",
        "noopener,noreferrer",
      );
    });
    openSpy.mockRestore();
  });

  it("renders empty state and handles search, category, and status filters", async () => {
    listDocsMock.mockResolvedValue({
      items: [],
      total: 0,
      limit: 100,
      offset: 0,
    });

    render(<VaultPage />);
    await waitFor(() => {
      expect(screen.getByText("Your document vault is empty")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Search documents"), {
      target: { value: "bescom" },
    });
    fireEvent.change(screen.getByLabelText("Filter by category"), {
      target: { value: "bill" },
    });
    fireEvent.change(screen.getByLabelText("Filter by extraction status"), {
      target: { value: "pending_review" },
    });

    await waitFor(() => {
      expect(listDocsMock).toHaveBeenLastCalledWith({
        q: "bescom",
        document_type: "bill",
        extraction_status: "pending_review",
        limit: 100,
      });
    });

    expect(screen.getByText("No matching documents")).toBeInTheDocument();

    const clearButtons = screen.getAllByRole("button", { name: /Clear filters/i });
    fireEvent.click(clearButtons[0]!);
    await waitFor(() => {
      expect(listDocsMock).toHaveBeenLastCalledWith({
        q: undefined,
        document_type: undefined,
        extraction_status: undefined,
        limit: 100,
      });
    });
  });

  it("validates uploads, handles upload error + retry, and uploads valid files", async () => {
    listDocsMock.mockResolvedValue({
      items: [],
      total: 0,
      limit: 100,
      offset: 0,
    });
    uploadDocMock
      .mockRejectedValueOnce(new Error("Upload service timed out"))
      .mockResolvedValueOnce({
        ...pendingDoc,
        id: "doc-uploaded",
        title: "Home Insurance",
        original_filename: "policy.pdf",
      });

    render(<VaultPage />);
    await waitFor(() => {
      expect(listDocsMock).toHaveBeenCalled();
    });

    const fileInput = screen.getByLabelText("Upload document file");

    // Unsupported format rejected client-side
    const badFile = new File(["hello"], "notes.txt", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(screen.getByText(/Unsupported format/i)).toBeInTheDocument();
    expect(uploadDocMock).not.toHaveBeenCalled();

    // Empty file rejected client-side
    const emptyFile = new File([], "empty.pdf", { type: "application/pdf" });
    fireEvent.change(fileInput, { target: { files: [emptyFile] } });
    expect(screen.getByText(/Selected file is empty/i)).toBeInTheDocument();
    expect(uploadDocMock).not.toHaveBeenCalled();

    // Oversized (>10 MB) file rejected client-side
    const bigBytes = new Uint8Array(10 * 1024 * 1024 + 1);
    const bigFile = new File([bigBytes], "huge.pdf", { type: "application/pdf" });
    fireEvent.change(fileInput, { target: { files: [bigFile] } });
    expect(screen.getByText(/exceeds the 10 MB maximum/i)).toBeInTheDocument();
    expect(uploadDocMock).not.toHaveBeenCalled();

    // Valid upload fails first, then succeeds on Retry
    fireEvent.change(screen.getByLabelText("Title (optional)"), {
      target: { value: "Home Insurance" },
    });
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "insurance" },
    });

    const validFile = new File(["%PDF-1.4"], "policy.pdf", {
      type: "application/pdf",
    });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(screen.getByText("Upload service timed out")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));

    await waitFor(() => {
      expect(uploadDocMock).toHaveBeenCalledTimes(2);
      expect(
        screen.getByText(/"Home Insurance" uploaded and queued for AI extraction/i),
      ).toBeInTheDocument();
    });
    expect(screen.getByText("Home Insurance")).toBeInTheDocument();
  });

  it("renders extraction review with confidence indicators, supports cancel edits, and confirms linked bill", async () => {
    getDocMock.mockResolvedValue(pendingDoc);
    getDownloadUrlMock.mockResolvedValue({
      url: "http://localhost:8000/api/v1/documents/doc-1/content?expires=9999999999&sig=abc",
      expires_in: 120,
      storage_backend: "local_dev",
    });
    getExtractionMock.mockResolvedValue({
      id: "ext-1",
      document_id: "doc-1",
      user_id: "u1",
      provider: "gemini",
      model_name: "gemini-2.0-flash",
      extracted_json: {
        document_type: "bill",
        title: "BESCOM Electricity",
        vendor_name: "BESCOM",
        amount: "1420.50",
        currency_code: "INR",
        due_date: "2026-12-28",
        billing_cycle: "monthly",
        suggested_category: "utilities",
        suggested_action: "bill",
      },
      confidence_scores: {
        title: 0.94,
        amount: 0.62,
        due_date: 0.88,
      },
      overall_confidence: "0.813",
      status: "pending_review",
      error_message: null,
      reviewed_at: null,
      created_at: "2026-12-12T00:00:00Z",
      updated_at: "2026-12-12T00:00:00Z",
    });
    confirmExtractionMock.mockResolvedValue({
      extraction_id: "ext-1",
      document_id: "doc-1",
      status: "confirmed",
      created_bill_id: "bill-1",
      created_task_id: null,
      created_reminder_id: null,
    });

    render(<DocumentDetailPage />);

    await waitFor(() => {
      expect(screen.getByDisplayValue("BESCOM Electricity")).toBeInTheDocument();
    });
    expect(screen.getByText(/62% · Verify/i)).toBeInTheDocument();
    expect(screen.getByText(/Signed preview URL expires in 120s/i)).toBeInTheDocument();

    // Refresh signed link
    fireEvent.click(screen.getByRole("button", { name: /Refresh link/i }));
    await waitFor(() => {
      expect(getDownloadUrlMock).toHaveBeenCalledTimes(2);
    });

    // Edit title, then click Cancel to discard unsaved edits
    fireEvent.change(screen.getByLabelText(/Extracted Title/i), {
      target: { value: "Temporary Edit" },
    });
    expect(screen.getByDisplayValue("Temporary Edit")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
    expect(screen.getByDisplayValue("BESCOM Electricity")).toBeInTheDocument();
    expect(
      screen.getByText(/Unsaved extraction edits discarded/i),
    ).toBeInTheDocument();

    // Edit amount and confirm
    fireEvent.change(screen.getByLabelText(/Amount/i), {
      target: { value: "1450.00" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Confirm & Save/i }));

    await waitFor(() => {
      expect(confirmExtractionMock).toHaveBeenCalled();
    });
    const callPayload = confirmExtractionMock.mock.calls[0]?.[1];
    expect(callPayload.create_bill.amount).toBe("1450.00");
  });

  it("handles processing and failed extraction states, reject, and accessible delete confirmation", async () => {
    getDocMock
      .mockResolvedValueOnce({
        ...pendingDoc,
        extraction_status: "processing",
        latest_extraction: null,
      })
      .mockResolvedValueOnce({
        ...pendingDoc,
        extraction_status: "failed",
        latest_extraction: {
          id: "ext-fail",
          status: "failed",
          overall_confidence: null,
          created_at: "2026-12-12T00:00:00Z",
          reviewed_at: null,
        },
      });
    getDownloadUrlMock.mockResolvedValue({
      url: "https://private.example/signed-doc-1?sig=xyz",
      expires_in: 120,
      storage_backend: "local_dev",
    });
    getExtractionMock.mockResolvedValueOnce({
      id: "ext-fail",
      document_id: "doc-1",
      user_id: "u1",
      provider: "gemini",
      model_name: "gemini-2.0-flash",
      extracted_json: {},
      confidence_scores: {},
      overall_confidence: null,
      status: "failed",
      error_message: "Document image was too blurry to parse.",
      reviewed_at: null,
      created_at: "2026-12-12T00:00:00Z",
      updated_at: "2026-12-12T00:00:00Z",
    });
    triggerExtractionMock.mockResolvedValue({
      document_id: "doc-1",
      extraction_status: "queued",
      job_id: "job-1",
    });
    deleteDocMock.mockResolvedValue(undefined);

    render(<DocumentDetailPage />);

    // Processing state + Refresh Status
    await waitFor(() => {
      expect(
        screen.getByText(/AI extraction is currently processing/i),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Refresh Status/i }));

    // Failed state + Run Extraction retry
    await waitFor(() => {
      expect(
        screen.getByText("Document image was too blurry to parse."),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Run Extraction/i }));
    await waitFor(() => {
      expect(triggerExtractionMock).toHaveBeenCalledWith("doc-1");
    });

    // Delete confirmation alertdialog
    fireEvent.click(screen.getByRole("button", { name: /^Delete$/i }));
    const confirmDialog = screen.getByRole("alertdialog");
    fireEvent.click(
      within(confirmDialog).getByRole("button", { name: /Confirm Delete/i }),
    );

    await waitFor(() => {
      expect(deleteDocMock).toHaveBeenCalledWith("doc-1");
      expect(replaceMock).toHaveBeenCalledWith("/vault");
    });
  });

  it("never displays 100% for empty or inapplicable resume fields and preserves zero confidence", async () => {
    getDocMock.mockResolvedValue({
      id: "doc-1",
      user_id: "u1",
      title: "Resume.pdf",
      document_type: "education",
      file_name: "Resume.pdf",
      file_extension: "pdf",
      mime_type: "application/pdf",
      file_size_bytes: 2048,
      extraction_status: "confirmed",
      latest_extraction: {
        id: "ext-resume",
        status: "confirmed",
        overall_confidence: "0.798",
        provider: "groq",
        model_name: "llama-3.3-70b-versatile",
        error_message: null,
        created_at: "2026-03-01T10:00:00Z",
      },
      expiry_date: null,
      notes: null,
      created_at: "2026-03-01T10:00:00Z",
      updated_at: "2026-03-01T10:00:00Z",
    });
    getExtractionMock.mockResolvedValue({
      id: "ext-resume",
      document_id: "doc-resume",
      user_id: "u1",
      provider: "groq",
      model_name: "llama-3.3-70b-versatile",
      raw_text_excerpt: "Jane Doe Resume",
      extracted_json: {
        document_type: "education",
        title: "Jane Doe - Software Engineer",
        vendor_name: "Example University",
        amount: null,
        currency_code: "INR",
        due_date: null,
        expiry_date: null,
        summary: "M.Tech graduate",
        suggested_action: "none",
      },
      confidence_scores: {
        title: 0.99,
        vendor_name: 0.0,
        amount: 1.0,
        due_date: 1.0,
        expiry_date: 1.0,
      },
      overall_confidence: "0.798",
      status: "confirmed",
      error_message: null,
      created_at: "2026-03-01T10:00:00Z",
      updated_at: "2026-03-01T10:00:00Z",
    });

    render(<DocumentDetailPage />);

    await waitFor(() => {
      expect(screen.getByText("99%")).toBeInTheDocument();
    });
    expect(screen.getByText("0% · Verify")).toBeInTheDocument();
    expect(screen.getAllByText("N/A")).toHaveLength(2);
    expect(screen.getByText("No score")).toBeInTheDocument();
    expect(screen.queryByText("100%")).not.toBeInTheDocument();
  });

  it("supports Trash tab: lists deleted docs, restores, permanently deletes, and empties trash", async () => {
    listDocsMock.mockResolvedValue({ items: [pendingDoc], total: 1 });
    listTrashMock.mockResolvedValue({
      items: [
        {
          id: "trash-1",
          title: "Old Receipt",
          document_type: "receipt",
          file_name: "old-receipt.pdf",
          deleted_at: "2026-12-10T00:00:00Z",
          days_remaining: 24,
        },
      ],
      total: 1,
    });
    restoreMock.mockResolvedValue(pendingDoc);
    permanentDeleteMock.mockResolvedValue(undefined);
    emptyTrashMock.mockResolvedValue({ deleted_count: 1 });

    render(<VaultPage />);

    await waitFor(() => {
      expect(screen.getByText("BESCOM Dec Bill")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("tab", { name: /Trash/i }));

    await waitFor(() => {
      expect(screen.getByText("Old Receipt")).toBeInTheDocument();
    });
    expect(screen.getByText(/24 days remaining/i)).toBeInTheDocument();

    // Restore
    fireEvent.click(screen.getByRole("button", { name: /^Restore$/i }));
    await waitFor(() => {
      expect(restoreMock).toHaveBeenCalledWith("trash-1");
    });

    // Re-populate trash and test permanent delete with confirmation
    listTrashMock.mockResolvedValue({
      items: [
        {
          id: "trash-2",
          title: "Disposable Doc",
          document_type: "bill",
          file_name: "disp.pdf",
          deleted_at: "2026-12-11T00:00:00Z",
          days_remaining: 25,
        },
      ],
      total: 1,
    });
    fireEvent.click(screen.getByRole("tab", { name: /Active Documents/i }));
    fireEvent.click(screen.getByRole("tab", { name: /Trash/i }));

    await waitFor(() => {
      expect(screen.getByText("Disposable Doc")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Permanently Delete/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /Confirm Permanent Delete/i }),
    );
    await waitFor(() => {
      expect(permanentDeleteMock).toHaveBeenCalledWith("trash-2");
    });

    // Empty Trash
    listTrashMock.mockResolvedValue({
      items: [
        {
          id: "trash-3",
          title: "Another Trash Doc",
          document_type: "warranty",
          file_name: "w.pdf",
          deleted_at: "2026-12-12T00:00:00Z",
          days_remaining: 26,
        },
      ],
      total: 1,
    });
    fireEvent.click(screen.getByRole("tab", { name: /Active Documents/i }));
    fireEvent.click(screen.getByRole("tab", { name: /Trash/i }));

    await waitFor(() => {
      expect(screen.getByText("Another Trash Doc")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /^Empty Trash$/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /Confirm Empty Trash/i }),
    );
    await waitFor(() => {
      expect(emptyTrashMock).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText("Trash is empty")).toBeInTheDocument();
  });
});
