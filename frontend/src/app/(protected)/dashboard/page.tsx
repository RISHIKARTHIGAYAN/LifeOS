"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

import { AttentionCentre } from "@/components/dashboard/AttentionCentre";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { DashboardSummaryCards } from "@/components/dashboard/DashboardSummaryCards";
import { RecentActivity } from "@/components/dashboard/RecentActivity";
import { UpcomingPayments } from "@/components/dashboard/UpcomingPayments";
import { UpcomingSchedule } from "@/components/dashboard/UpcomingSchedule";
import { useUserProfile } from "@/components/layout/UserProfileContext";
import { ErrorBanner, LoadingState } from "@/components/ui/StateBlocks";
import { dashboardApi } from "@/lib/api-client";
import type { DashboardSummary } from "@/types/core";

export default function DashboardPage() {
  const profile = useUserProfile();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await dashboardApi.getSummary(7);
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard summary");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (loading) {
    return <LoadingState label="Loading today's overview..." />;
  }

  if (error || !summary) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <ErrorBanner
          message={error ?? "Unable to load dashboard"}
          onRetry={() => void loadDashboard()}
        />
      </div>
    );
  }

  const prefs = profile?.preferences;
  const locale = prefs?.locale ?? "en-IN";
  const overdueCount =
    summary.attention_today.overdue_bills.length +
    summary.attention_today.overdue_tasks.length +
    summary.attention_today.overdue_reminders.length;
  const dueTodayCount =
    summary.attention_today.due_today_bills.length +
    summary.attention_today.due_today_tasks.length;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <DashboardHeader
        fullName={profile?.full_name}
        timezone={summary.timezone}
        currencyCode={summary.currency_code}
        locale={locale}
        overdueCount={overdueCount}
        dueTodayCount={dueTodayCount}
      />

      {summary.upcoming_responsibilities.pending_extractions_count > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-xl)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] px-5 py-3.5 text-sm text-[var(--color-warning-text)]"
        >
          <span>
            You have{" "}
            <strong>{summary.upcoming_responsibilities.pending_extractions_count}</strong>{" "}
            uploaded document(s) waiting for AI extraction review.
          </span>
          <Link
            href="/vault?status=pending_review"
            className="rounded-[var(--radius-md)] bg-[var(--color-warning-solid)] px-3.5 py-1.5 text-xs font-medium text-[var(--color-text-on-accent)] transition-colors duration-[var(--duration-fast)] hover:opacity-90"
          >
            Review in Vault
          </Link>
        </div>
      )}

      <DashboardSummaryCards
        summary={summary}
        locale={locale}
        overdueCount={overdueCount}
        dueTodayCount={dueTodayCount}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <AttentionCentre
            summary={summary}
            prefs={prefs}
            locale={locale}
            overdueCount={overdueCount}
            dueTodayCount={dueTodayCount}
          />
          <UpcomingSchedule summary={summary} prefs={prefs} />
        </div>
        <div className="space-y-6 lg:col-span-5">
          <UpcomingPayments summary={summary} prefs={prefs} locale={locale} />
          <RecentActivity summary={summary} prefs={prefs} locale={locale} />
        </div>
      </div>
    </div>
  );
}
