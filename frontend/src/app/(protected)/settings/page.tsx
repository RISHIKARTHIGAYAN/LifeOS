"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";

import { useUserProfile } from "@/components/layout/UserProfileContext";
import { clearServiceWorkerCaches } from "@/components/pwa/PwaManager";
import { AccountDangerSection } from "@/components/settings/AccountDangerSection";
import { AppearanceSection } from "@/components/settings/AppearanceSection";
import { DataPrivacySection } from "@/components/settings/DataPrivacySection";
import { NotificationsSection } from "@/components/settings/NotificationsSection";
import { PreferencesSection } from "@/components/settings/PreferencesSection";
import { ProfileSection } from "@/components/settings/ProfileSection";
import { SecuritySection } from "@/components/settings/SecuritySection";
import {
  SettingsNav,
  type SettingsSectionId,
} from "@/components/settings/SettingsNav";
import { ErrorBanner, LoadingState } from "@/components/ui/StateBlocks";
import {
  authApi,
  clearAuthSession,
  pushSubscriptionsApi,
  settingsApi,
} from "@/lib/api-client";
import type { UserPreferences, UserProfile } from "@/types/auth";
import type { PushSubscriptionItem, VapidPublicKeyResponse } from "@/types/core";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function SettingsPage() {
  const router = useRouter();
  const contextProfile = useUserProfile();

  const [activeSection, setActiveSection] =
    useState<SettingsSectionId>("profile");
  const [profile, setProfile] = useState<UserProfile | null>(
    contextProfile ?? null,
  );
  const [prefs, setPrefs] = useState<UserPreferences | null>(null);
  const [savedPrefs, setSavedPrefs] = useState<UserPreferences | null>(null);
  const [subs, setSubs] = useState<PushSubscriptionItem[]>([]);
  const [vapid, setVapid] = useState<VapidPublicKeyResponse>({
    configured: false,
    public_key: null,
  });

  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signingOutAll, setSigningOutAll] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const profilePromise =
        typeof authApi.getMe === "function"
          ? authApi.getMe().catch(() => null)
          : Promise.resolve(null);

      const [p, s, v, me] = await Promise.all([
        settingsApi.getPreferences(),
        pushSubscriptionsApi.list(),
        pushSubscriptionsApi.getVapidPublicKey(),
        profilePromise,
      ]);

      setPrefs(p);
      setSavedPrefs(p);
      setSubs(s);
      setVapid(v);
      if (me) {
        setProfile(me);
      } else if (contextProfile) {
        setProfile(contextProfile);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load settings");
    } finally {
      setLoading(false);
    }
  }, [contextProfile]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  async function handleSaveProfile(fullName: string): Promise<boolean> {
    if (savingProfile) return false;
    setError(null);
    setSuccessMsg(null);
    setSavingProfile(true);
    try {
      const updated = await authApi.updateMe({ full_name: fullName });
      setProfile(updated);
      setSuccessMsg("Profile updated.");
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update profile");
      return false;
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleResendVerification() {
    if (!profile?.email || resendingVerification) return;
    setError(null);
    setSuccessMsg(null);
    setResendingVerification(true);
    try {
      const res = await authApi.resendVerification(profile.email);
      setSuccessMsg(res.message);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to resend verification email",
      );
    } finally {
      setResendingVerification(false);
    }
  }

  async function handleSavePreferences(message = "Preferences saved.") {
    if (!prefs || savingPrefs) return;
    setError(null);
    setSuccessMsg(null);

    if (
      prefs.quiet_hours_enabled &&
      (!prefs.quiet_hours_start || !prefs.quiet_hours_end)
    ) {
      setError("Please specify both quiet hours start and end times.");
      return;
    }

    setSavingPrefs(true);
    try {
      const updated = await settingsApi.updatePreferences({
        currency_code: prefs.currency_code.trim().toUpperCase(),
        locale: prefs.locale,
        date_format: prefs.date_format as
          | "DD/MM/YYYY"
          | "MM/DD/YYYY"
          | "YYYY-MM-DD",
        ai_auto_extract_enabled: prefs.ai_auto_extract_enabled,
        timezone: prefs.timezone,
        in_app_notifications_enabled: prefs.in_app_notifications_enabled,
        email_notifications_enabled: prefs.email_notifications_enabled,
        push_notifications_enabled: prefs.push_notifications_enabled,
        bill_lead_days: prefs.bill_lead_days,
        task_lead_hours: prefs.task_lead_hours,
        event_lead_minutes: prefs.event_lead_minutes,
        reminder_lead_days: prefs.reminder_lead_days,
        quiet_hours_enabled: prefs.quiet_hours_enabled,
        quiet_hours_start: prefs.quiet_hours_start,
        quiet_hours_end: prefs.quiet_hours_end,
      });
      setPrefs(updated);
      setSavedPrefs(updated);
      setSuccessMsg(message);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save preferences",
      );
    } finally {
      setSavingPrefs(false);
    }
  }

  function updatePrefsDraft(
    updater: (prev: UserPreferences) => UserPreferences,
  ) {
    setPrefs((prev) => (prev ? updater(prev) : prev));
  }

  function resetRegionalPreferences() {
    if (!savedPrefs) return;
    setPrefs((prev) =>
      prev
        ? {
            ...prev,
            timezone: savedPrefs.timezone,
            currency_code: savedPrefs.currency_code,
            locale: savedPrefs.locale,
            date_format: savedPrefs.date_format,
            ai_auto_extract_enabled: savedPrefs.ai_auto_extract_enabled,
          }
        : prev,
    );
  }

  function resetNotificationPreferences() {
    if (!savedPrefs) return;
    setPrefs((prev) =>
      prev
        ? {
            ...prev,
            in_app_notifications_enabled:
              savedPrefs.in_app_notifications_enabled,
            email_notifications_enabled: savedPrefs.email_notifications_enabled,
            push_notifications_enabled: savedPrefs.push_notifications_enabled,
            bill_lead_days: savedPrefs.bill_lead_days,
            task_lead_hours: savedPrefs.task_lead_hours,
            event_lead_minutes: savedPrefs.event_lead_minutes,
            reminder_lead_days: savedPrefs.reminder_lead_days,
            quiet_hours_enabled: savedPrefs.quiet_hours_enabled,
            quiet_hours_start: savedPrefs.quiet_hours_start,
            quiet_hours_end: savedPrefs.quiet_hours_end,
          }
        : prev,
    );
  }

  async function handleEnableBrowserPush() {
    setError(null);
    setSuccessMsg(null);

    if (
      typeof window === "undefined" ||
      !("Notification" in window) ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window)
    ) {
      setError("Web Push notifications are not supported in this browser.");
      return;
    }
    if (!vapid.configured || !vapid.public_key) {
      setError("Web Push VAPID keys are not configured on the server.");
      return;
    }

    setPushBusy(true);
    try {
      const permission = await window.Notification.requestPermission();
      if (permission !== "granted") {
        setError("Browser notification permission was not granted.");
        return;
      }

      if (process.env.NODE_ENV !== "production") {
        setError(
          "Web Push notifications are only available in production mode.",
        );
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid.public_key),
      });
      const json = sub.toJSON();
      const p256dh = json.keys?.p256dh;
      const auth = json.keys?.auth;
      if (!json.endpoint || !p256dh || !auth) {
        setError("Browser did not return valid push subscription keys.");
        return;
      }

      const saved = await pushSubscriptionsApi.register({
        endpoint: json.endpoint,
        keys: { p256dh, auth },
        user_agent: navigator.userAgent,
      });
      setSubs((prev) => [saved, ...prev.filter((x) => x.id !== saved.id)]);
      if (prefs && !prefs.push_notifications_enabled) {
        const updatedPrefs = await settingsApi.updatePreferences({
          push_notifications_enabled: true,
        });
        setPrefs(updatedPrefs);
        setSavedPrefs(updatedPrefs);
      }
      setSuccessMsg("Browser Web Push subscription enabled.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to enable Web Push",
      );
    } finally {
      setPushBusy(false);
    }
  }

  async function handleRemoveSub(id: string) {
    setError(null);
    try {
      await pushSubscriptionsApi.delete(id);
      setSubs((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to remove subscription",
      );
    }
  }

  async function handleChangePassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<boolean> {
    setError(null);
    setSuccessMsg(null);
    setChangingPassword(true);
    try {
      await authApi.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      clearServiceWorkerCaches();
      router.replace("/login");
      return true;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to change password",
      );
      setChangingPassword(false);
      return false;
    }
  }

  async function handleSignOut() {
    setError(null);
    setSigningOut(true);
    try {
      await authApi.logout().catch(() => undefined);
      clearAuthSession();
      clearServiceWorkerCaches();
      router.replace("/login");
    } finally {
      setSigningOut(false);
    }
  }

  async function handleSignOutAll() {
    setError(null);
    setSigningOutAll(true);
    try {
      await authApi.logoutAll();
      clearAuthSession();
      clearServiceWorkerCaches();
      router.replace("/login");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to revoke all active sessions",
      );
      setSigningOutAll(false);
    }
  }

  async function handleExport(format: "zip" | "json") {
    if (exporting) return;
    setError(null);
    setSuccessMsg(null);
    setExporting(true);
    try {
      const res = await settingsApi.exportData(format);
      const blob = await settingsApi.downloadExportBlob(res.download_url);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `lifeos-export.${res.format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setSuccessMsg(
        `Data export (${res.format.toUpperCase()}) generated and downloaded.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export data");
    } finally {
      setExporting(false);
    }
  }

  async function handleDeleteAccount(
    confirmation: string,
    currentPassword: string,
  ): Promise<string | null> {
    setError(null);
    setDeletingAccount(true);
    try {
      await settingsApi.deleteAccount(confirmation, currentPassword);
      clearAuthSession();
      clearServiceWorkerCaches();
      router.replace("/login");
      return null;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Account deletion failed";
      setError(msg);
      setDeletingAccount(false);
      return msg;
    }
  }

  if (loading) {
    return <LoadingState label="Loading settings..." />;
  }

  if (!prefs || !savedPrefs) {
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <ErrorBanner
          message={error ?? "Failed to load settings."}
          onRetry={() => void loadSettings()}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text-primary)]">
          Settings &amp; Privacy
        </h1>
        <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
          Manage your profile, regional preferences, notifications, security, data
          exports, and account lifecycle.
        </p>
      </header>

      {error && (
        <ErrorBanner message={error} onRetry={() => void loadSettings()} />
      )}
      {successMsg && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-[var(--radius-xl)] border border-[var(--color-success-border)] bg-[var(--color-success-bg)] px-4 py-3 text-sm text-[var(--color-success-text)]"
        >
          <CheckCircle2
            className="h-4 w-4 shrink-0 text-[var(--color-success-solid)]"
            aria-hidden="true"
          />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="lg:w-56 lg:shrink-0">
          <SettingsNav
            activeSection={activeSection}
            onSelectSection={setActiveSection}
          />
        </div>

        <div className="min-w-0 flex-1 space-y-6">
          <ProfileSection
            profile={profile}
            prefs={savedPrefs}
            saving={savingProfile}
            resendingVerification={resendingVerification}
            onSaveProfile={handleSaveProfile}
            onResendVerification={
              typeof authApi.resendVerification === "function"
                ? handleResendVerification
                : undefined
            }
          />

          <AppearanceSection />

          <PreferencesSection
            prefs={prefs}
            savedPrefs={savedPrefs}
            saving={savingPrefs}
            onChange={updatePrefsDraft}
            onResetRegional={resetRegionalPreferences}
            onSave={() => handleSavePreferences("Preferences saved.")}
          />

          <NotificationsSection
            prefs={prefs}
            savedPrefs={savedPrefs}
            subs={subs}
            vapid={vapid}
            saving={savingPrefs}
            pushBusy={pushBusy}
            onChange={updatePrefsDraft}
            onResetNotifications={resetNotificationPreferences}
            onSave={() =>
              handleSavePreferences("Notification preferences saved.")
            }
            onEnableBrowserPush={handleEnableBrowserPush}
            onRemoveSub={handleRemoveSub}
          />

          <SecuritySection
            changingPassword={changingPassword}
            signingOut={signingOut}
            signingOutAll={signingOutAll}
            onChangePassword={handleChangePassword}
            onSignOut={handleSignOut}
            onSignOutAll={handleSignOutAll}
          />

          <DataPrivacySection
            exporting={exporting}
            onExport={handleExport}
          />

          <AccountDangerSection
            deletingAccount={deletingAccount}
            onDeleteAccount={handleDeleteAccount}
          />
        </div>
      </div>
    </div>
  );
}
