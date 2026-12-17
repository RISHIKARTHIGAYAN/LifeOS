"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, LogOut, Menu } from "lucide-react";

import type { UserProfile } from "@/types/auth";

interface HeaderProps {
  profile: UserProfile | null;
  unreadCount?: number;
  onMenuOpen: () => void;
  onSignOut: () => void;
  signingOut: boolean;
}

const PAGE_TITLES: Array<{ prefix: string; title: string }> = [
  { prefix: "/dashboard", title: "Dashboard" },
  { prefix: "/tasks", title: "Tasks" },
  { prefix: "/reminders", title: "Reminders" },
  { prefix: "/bills", title: "Bills & Subscriptions" },
  { prefix: "/vault", title: "Document Vault" },
  { prefix: "/calendar", title: "Calendar" },
  { prefix: "/notifications", title: "Notifications" },
  { prefix: "/settings", title: "Settings" },
];

function getPageTitle(pathname: string): string {
  const match = PAGE_TITLES.find(
    (item) => pathname === item.prefix || pathname.startsWith(`${item.prefix}/`),
  );
  return match?.title ?? "Personal Workspace";
}

function getInitials(profile: UserProfile | null): string {
  const source = profile?.full_name?.trim() || profile?.email?.trim() || "U";
  const parts = source.split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const second = parts[1]?.[0] ?? "";
  if (first && second) {
    return `${first}${second}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function Header({
  profile,
  unreadCount = 0,
  onMenuOpen,
  onSignOut,
  signingOut,
}: HeaderProps) {
  const pathname = usePathname();
  const pageTitle = getPageTitle(pathname);
  const displayName = profile?.full_name || profile?.email || "Account";
  const initials = getInitials(profile);

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-[var(--color-border-default)] bg-[var(--color-bg-surface)]/95 px-4 backdrop-blur-xs sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onMenuOpen}
          className="rounded-[var(--radius-md)] p-2 text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-muted)] hover:text-[var(--color-text-primary)] lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-[var(--color-text-primary)]">
            {pageTitle}
          </p>
          <p className="hidden truncate text-xs text-[var(--color-text-muted)] sm:block">
            {profile
              ? `${profile.preferences.currency_code} · ${profile.preferences.timezone}`
              : "Loading preferences..."}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3">
        <Link
          href="/notifications"
          aria-label={`Notifications (${unreadCount} unread)`}
          className="relative rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] p-2 text-[var(--color-text-secondary)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-subtle)] hover:text-[var(--color-text-primary)]"
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
          {unreadCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--color-error-solid)] px-1 text-[10px] font-semibold text-[var(--color-text-on-accent)]">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </Link>

        <div className="flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] px-2.5 py-1.5">
          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent-subtle)] text-[11px] font-semibold text-[var(--color-accent-primary)]"
            aria-hidden="true"
          >
            {initials}
          </span>
          <div className="hidden text-left sm:block">
            <p className="text-xs font-medium text-[var(--color-text-primary)]">{displayName}</p>
            {profile?.full_name && (
              <p className="text-[11px] text-[var(--color-text-muted)]">{profile.email}</p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          disabled={signingOut}
          className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-3 text-xs font-medium text-[var(--color-text-secondary)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-bg-subtle)] hover:text-[var(--color-text-primary)] disabled:pointer-events-none disabled:opacity-60"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">{signingOut ? "Signing out..." : "Sign out"}</span>
        </button>
      </div>
    </header>
  );
}
