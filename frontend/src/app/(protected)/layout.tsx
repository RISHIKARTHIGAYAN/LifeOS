"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { UserProfileProvider } from "@/components/layout/UserProfileContext";
import { clearServiceWorkerCaches } from "@/components/pwa/PwaManager";
import {
  ApiClientError,
  authApi,
  clearAuthSession,
  getAccessToken,
  notificationsApi,
} from "@/lib/api-client";
import type { UserProfile } from "@/types/auth";

export default function ProtectedLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [signingOut, setSigningOut] = useState(false);

  const loadSessionAndProfile = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      let token = getAccessToken();
      if (!token) {
        const refreshed = await authApi.refresh();
        token = refreshed?.access_token ?? null;
      }
      if (!token) {
        clearAuthSession();
        router.replace("/login");
        return;
      }

      const me = await authApi.getMe();
      setProfile(me);
      const unread = await notificationsApi
        .unreadCount()
        .catch(() => ({ unread_count: 0 }));
      setUnreadCount(unread.unread_count);
      setLoading(false);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        clearAuthSession();
        router.replace("/login");
        return;
      }
      setError(
        err instanceof Error ? err.message : "Unable to load your profile from the API.",
      );
      setLoading(false);
    }
  }, [router]);

  const refreshUnreadCount = useCallback(async () => {
    const unread = await notificationsApi
      .unreadCount()
      .catch(() => ({ unread_count: 0 }));
    setUnreadCount(unread.unread_count);
  }, []);

  useEffect(() => {
    void loadSessionAndProfile();
  }, [loadSessionAndProfile]);

  useEffect(() => {
    const handleNotificationsUpdated = () => {
      void refreshUnreadCount();
    };
    window.addEventListener("lifeos:notifications-updated", handleNotificationsUpdated);
    return () => {
      window.removeEventListener("lifeos:notifications-updated", handleNotificationsUpdated);
    };
  }, [refreshUnreadCount]);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await authApi.logout().catch(() => undefined);
      clearAuthSession();
      clearServiceWorkerCaches();
    } finally {
      setSigningOut(false);
      router.replace("/login");
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-slate-800" />
          <span>Loading your LifeOS workspace...</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md rounded-2xl border border-rose-200 bg-white p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
            <div>
              <h1 className="text-base font-semibold text-slate-900">
                Could not connect to LifeOS
              </h1>
              <p className="mt-1 text-sm text-slate-600">{error}</p>
              <button
                type="button"
                onClick={() => void loadSessionAndProfile()}
                className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                Retry
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <UserProfileProvider profile={profile}>
      <AppShell
        profile={profile}
        unreadCount={unreadCount}
        onSignOut={handleSignOut}
        signingOut={signingOut}
      >
        {children}
      </AppShell>
    </UserProfileProvider>
  );
}
