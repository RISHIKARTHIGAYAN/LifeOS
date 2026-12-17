import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SettingsPage from "@/app/(protected)/settings/page";

const replaceMock = vi.fn();
const getMeMock = vi.fn();
const updateMeMock = vi.fn();
const resendVerificationMock = vi.fn();
const changePasswordMock = vi.fn();
const logoutMock = vi.fn();
const logoutAllMock = vi.fn();
const clearAuthSessionMock = vi.fn();
const getPrefsMock = vi.fn();
const updatePrefsMock = vi.fn();
const exportDataMock = vi.fn();
const downloadExportBlobMock = vi.fn();
const deleteAccountMock = vi.fn();
const listSubsMock = vi.fn();
const getVapidMock = vi.fn();
const deleteSubMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
}));

vi.mock("@/lib/api-client", () => ({
  clearAuthSession: (...args: unknown[]) => clearAuthSessionMock(...args),
  authApi: {
    getMe: (...args: unknown[]) => getMeMock(...args),
    updateMe: (...args: unknown[]) => updateMeMock(...args),
    resendVerification: (...args: unknown[]) => resendVerificationMock(...args),
    changePassword: (...args: unknown[]) => changePasswordMock(...args),
    logout: (...args: unknown[]) => logoutMock(...args),
    logoutAll: (...args: unknown[]) => logoutAllMock(...args),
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
    delete: (...args: unknown[]) => deleteSubMock(...args),
  },
}));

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

const baseProfile = {
  id: "u1",
  email: "aarav@example.com",
  full_name: "Aarav Sharma",
  avatar_url: null,
  role: "user",
  email_verified: false,
  created_at: "2026-12-01T00:00:00Z",
  preferences: basePrefs,
};

describe("SettingsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getMeMock.mockResolvedValue(baseProfile);
    getPrefsMock.mockResolvedValue(basePrefs);
    listSubsMock.mockResolvedValue([]);
    getVapidMock.mockResolvedValue({ configured: false, public_key: null });
    logoutMock.mockResolvedValue(undefined);
    logoutAllMock.mockResolvedValue(undefined);
  });

  it("handles loading, error retry, section navigation, and Profile editing with unchanged/validation guards", async () => {
    getPrefsMock.mockRejectedValueOnce(new Error("Preferences service unavailable"));
    getPrefsMock.mockResolvedValueOnce(basePrefs);
    updateMeMock.mockResolvedValue({
      ...baseProfile,
      full_name: "Aarav Mehta",
    });
    resendVerificationMock.mockResolvedValue({
      message: "Verification email sent.",
    });

    render(<SettingsPage />);
    expect(screen.getByText("Loading settings...")).toBeInTheDocument();

    await waitFor(() => {
      expect(
        screen.getByText("Preferences service unavailable"),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText("Aarav Sharma")).toBeInTheDocument();
    });
    expect(screen.getByText("aarav@example.com")).toBeInTheDocument();
    expect(screen.getByText("Verification pending")).toBeInTheDocument();

    // Section navigation updates aria-current
    const securityNav = screen
      .getByRole("navigation", { name: /Settings sections/i })
      .querySelectorAll("button")[4]!;
    fireEvent.click(securityNav);
    expect(securityNav).toHaveAttribute("aria-current", "true");

    // Resend verification email
    fireEvent.click(screen.getByRole("button", { name: /Resend Verification/i }));
    await waitFor(() => {
      expect(resendVerificationMock).toHaveBeenCalledWith("aarav@example.com");
      expect(screen.getByText("Verification email sent.")).toBeInTheDocument();
    });

    // Open Edit Profile: Save Profile disabled while unchanged
    fireEvent.click(screen.getByRole("button", { name: /Edit Profile/i }));
    const saveProfileBtn = screen.getByRole("button", { name: /Save Profile/i });
    expect(saveProfileBtn).toBeDisabled();
    expect(updateMeMock).not.toHaveBeenCalled();

    // Blank name validation
    fireEvent.change(screen.getByLabelText(/Full Name/i), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Profile/i }));
    expect(screen.getByText("Full name cannot be empty.")).toBeInTheDocument();
    expect(updateMeMock).not.toHaveBeenCalled();

    // Valid name saves and updates UI
    fireEvent.change(screen.getByLabelText(/Full Name/i), {
      target: { value: "Aarav Mehta" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Profile/i }));

    await waitFor(() => {
      expect(updateMeMock).toHaveBeenCalledWith({ full_name: "Aarav Mehta" });
      expect(screen.getByText("Aarav Mehta")).toBeInTheDocument();
      expect(screen.getByText("Profile updated.")).toBeInTheDocument();
    });
  });

  it("loads and saves Personal Preferences, validates currency, and supports Cancel/failure recovery", async () => {
    updatePrefsMock
      .mockRejectedValueOnce(new Error("Invalid timezone"))
      .mockResolvedValueOnce({
        ...basePrefs,
        timezone: "America/New_York",
        locale: "en-US",
        currency_code: "USD",
        date_format: "MM/DD/YYYY",
      });

    render(<SettingsPage />);
    await waitFor(() => {
      expect(screen.getByLabelText("Timezone")).toHaveValue("Asia/Kolkata");
    });

    // Invalid currency rejected client-side
    fireEvent.change(screen.getByLabelText("Default Currency"), {
      target: { value: "12" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Preferences/i }));
    expect(
      screen.getByText(/Enter a valid 3-letter ISO currency code/i),
    ).toBeInTheDocument();
    expect(updatePrefsMock).not.toHaveBeenCalled();

    // Update valid preferences -> API fails first -> Cancel reverts cleanly
    fireEvent.change(screen.getByLabelText("Default Currency"), {
      target: { value: "USD" },
    });
    fireEvent.change(screen.getByLabelText("Timezone"), {
      target: { value: "America/New_York" },
    });
    fireEvent.change(screen.getByLabelText("Locale"), {
      target: { value: "en-US" },
    });
    fireEvent.change(screen.getByLabelText("Date Format"), {
      target: { value: "MM/DD/YYYY" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Save Preferences/i }));
    await waitFor(() => {
      expect(screen.getByText("Invalid timezone")).toBeInTheDocument();
    });

    // Cancel reverts back to persisted INR / Asia/Kolkata
    const prefsSection = screen.getByRole("region", {
      name: /Personal Preferences/i,
    });
    fireEvent.click(within(prefsSection).getByRole("button", { name: /^Cancel$/i }));
    expect(screen.getByLabelText("Default Currency")).toHaveValue("INR");
    expect(screen.getByLabelText("Timezone")).toHaveValue("Asia/Kolkata");

    // Re-apply and save successfully
    fireEvent.change(screen.getByLabelText("Default Currency"), {
      target: { value: "USD" },
    });
    fireEvent.change(screen.getByLabelText("Timezone"), {
      target: { value: "America/New_York" },
    });
    fireEvent.change(screen.getByLabelText("Locale"), {
      target: { value: "en-US" },
    });
    fireEvent.change(screen.getByLabelText("Date Format"), {
      target: { value: "MM/DD/YYYY" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Preferences/i }));

    await waitFor(() => {
      expect(updatePrefsMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          currency_code: "USD",
          locale: "en-US",
          timezone: "America/New_York",
          date_format: "MM/DD/YYYY",
        }),
      );
      expect(screen.getByText("Preferences saved.")).toBeInTheDocument();
    });
  });

  it("manages Notification lead times, quiet hours validation, and Web Push permission states", async () => {
    updatePrefsMock.mockResolvedValue({
      ...basePrefs,
      bill_lead_days: 7,
      quiet_hours_enabled: true,
      quiet_hours_start: "22:00",
      quiet_hours_end: "07:00",
    });

    render(<SettingsPage />);
    await waitFor(() => {
      expect(screen.getByLabelText(/Bill Lead Time/i)).toHaveValue(3);
    });

    // Invalid lead time rejected
    fireEvent.change(screen.getByLabelText(/Bill Lead Time/i), {
      target: { value: "99" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Save Notification Settings/i }),
    );
    expect(screen.getByText("Must be between 0 and 30 days.")).toBeInTheDocument();
    expect(updatePrefsMock).not.toHaveBeenCalled();

    // Valid lead time + quiet hours save
    fireEvent.change(screen.getByLabelText(/Bill Lead Time/i), {
      target: { value: "7" },
    });
    fireEvent.click(screen.getByLabelText(/Enable Quiet Hours/i));
    fireEvent.click(
      screen.getByRole("button", { name: /Save Notification Settings/i }),
    );

    await waitFor(() => {
      expect(updatePrefsMock).toHaveBeenCalledWith(
        expect.objectContaining({
          bill_lead_days: 7,
          quiet_hours_enabled: true,
          quiet_hours_start: "22:00",
          quiet_hours_end: "07:00",
        }),
      );
      expect(
        screen.getByText("Notification preferences saved."),
      ).toBeInTheDocument();
    });

    // Unsupported browser push message
    fireEvent.click(screen.getByRole("button", { name: /Enable Browser Push/i }));
    await waitFor(() => {
      expect(
        screen.getByText(
          /Web Push notifications are not supported in this browser/i,
        ),
      ).toBeInTheDocument();
    });
  });

  it("validates password changes, prevents duplicate submits, and handles Sign out / Sign out all sessions", async () => {
    let resolveChange!: (v: unknown) => void;
    changePasswordMock
      .mockRejectedValueOnce(new Error("Current password is incorrect"))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveChange = resolve;
          }),
      );

    render(<SettingsPage />);
    await waitFor(() => {
      expect(screen.getByLabelText("Current password")).toBeInTheDocument();
    });

    // Weak password + mismatch validation
    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "OldPass1!" },
    });
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "weak" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "other" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Update Password/i }));

    expect(
      screen.getByText(/Password must be 8–128 characters/i),
    ).toBeInTheDocument();
    expect(screen.getByText("New passwords do not match.")).toBeInTheDocument();
    expect(changePasswordMock).not.toHaveBeenCalled();

    // Failed password change
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "NewStrongPass1!" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "NewStrongPass1!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Update Password/i }));

    await waitFor(() => {
      expect(
        screen.getByText("Current password is incorrect"),
      ).toBeInTheDocument();
    });
    expect(replaceMock).not.toHaveBeenCalled();

    // Pending password change prevents duplicate submissions
    fireEvent.click(screen.getByRole("button", { name: /Update Password/i }));
    fireEvent.click(screen.getByRole("button", { name: /Updating.../i }));
    expect(changePasswordMock).toHaveBeenCalledTimes(2);

    resolveChange({ message: "Password changed" });
    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/login");
    });

    // Sign out & Sign out all sessions
    replaceMock.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /^Sign out$/i }));
    await waitFor(() => {
      expect(logoutMock).toHaveBeenCalledTimes(1);
      expect(clearAuthSessionMock).toHaveBeenCalled();
      expect(replaceMock).toHaveBeenCalledWith("/login");
    });

    replaceMock.mockClear();
    fireEvent.click(
      screen.getByRole("button", { name: /Sign out all sessions/i }),
    );
    await waitFor(() => {
      expect(logoutAllMock).toHaveBeenCalledTimes(1);
      expect(replaceMock).toHaveBeenCalledWith("/login");
    });
  });

  it("handles data export success/failure and account deletion safeguards + Escape key", async () => {
    exportDataMock.mockRejectedValueOnce(new Error("Export rate limit reached"));
    exportDataMock.mockResolvedValueOnce({
      export_id: "exp1",
      format: "zip",
      download_url: "/api/v1/settings/exports/exp1?format=zip&expires=999&sig=abc",
      expires_in: 300,
      record_counts: { bills: 2 },
    });
    downloadExportBlobMock.mockResolvedValue(new Blob(["zipdata"]));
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
      expect(
        screen.getByRole("button", { name: /Export ZIP/i }),
      ).toBeInTheDocument();
    });

    // Failed export shows error
    fireEvent.click(screen.getByRole("button", { name: /Export ZIP/i }));
    await waitFor(() => {
      expect(screen.getByText("Export rate limit reached")).toBeInTheDocument();
    });

    // Successful export
    fireEvent.click(screen.getByRole("button", { name: /Export ZIP/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Data export \(ZIP\) generated and downloaded/i),
      ).toBeInTheDocument();
    });

    // Account deletion modal opens and closes with Escape
    fireEvent.click(screen.getByRole("button", { name: /Delete Account/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Open again and validate confirmation phrase & password
    fireEvent.click(screen.getByRole("button", { name: /Delete Account/i }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Account password"), {
      target: { value: "CurrentPassword1!" },
    });
    fireEvent.change(within(dialog).getByLabelText("Confirmation phrase"), {
      target: { value: "WRONG PHRASE" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: /Permanently Delete/i }),
    );
    expect(
      within(dialog).getByText(/Type "DELETE MY ACCOUNT" to confirm/i),
    ).toBeInTheDocument();
    expect(deleteAccountMock).not.toHaveBeenCalled();

    // Valid deletion clears session and redirects
    fireEvent.change(within(dialog).getByLabelText("Confirmation phrase"), {
      target: { value: "DELETE MY ACCOUNT" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: /Permanently Delete/i }),
    );

    await waitFor(() => {
      expect(deleteAccountMock).toHaveBeenCalledWith(
        "DELETE MY ACCOUNT",
        "CurrentPassword1!",
      );
      expect(clearAuthSessionMock).toHaveBeenCalled();
      expect(replaceMock).toHaveBeenCalledWith("/login");
    });
  });
});
