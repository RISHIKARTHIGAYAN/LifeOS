"use client";

import { useState, type ReactNode } from "react";

import { Header } from "@/components/layout/Header";
import { Sidebar } from "@/components/layout/Sidebar";
import type { UserProfile } from "@/types/auth";

interface AppShellProps {
  profile: UserProfile | null;
  unreadCount?: number;
  onSignOut: () => void;
  signingOut: boolean;
  children: ReactNode;
}

export function AppShell({
  profile,
  unreadCount = 0,
  onSignOut,
  signingOut,
  children,
}: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  return (
    <div className="flex min-h-screen bg-[var(--color-bg-canvas)] text-[var(--color-text-primary)]">
      <Sidebar
        open={sidebarOpen}
        collapsed={sidebarCollapsed}
        onClose={() => setSidebarOpen(false)}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          profile={profile}
          unreadCount={unreadCount}
          onMenuOpen={() => setSidebarOpen(true)}
          onSignOut={onSignOut}
          signingOut={signingOut}
        />
        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
