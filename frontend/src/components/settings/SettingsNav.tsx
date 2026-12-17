"use client";

import {
  AlertTriangle,
  Bell,
  Database,
  Globe,
  Palette,
  Shield,
  User,
} from "lucide-react";

export type SettingsSectionId =
  | "profile"
  | "appearance"
  | "preferences"
  | "notifications"
  | "security"
  | "privacy"
  | "account";

export interface SettingsNavItem {
  id: SettingsSectionId;
  label: string;
  Icon: typeof User;
  danger?: boolean;
}

export const SETTINGS_NAV_ITEMS: SettingsNavItem[] = [
  { id: "profile", label: "Profile", Icon: User },
  { id: "appearance", label: "Appearance", Icon: Palette },
  { id: "preferences", label: "Preferences", Icon: Globe },
  { id: "notifications", label: "Notifications", Icon: Bell },
  { id: "security", label: "Security", Icon: Shield },
  { id: "privacy", label: "Data & Privacy", Icon: Database },
  { id: "account", label: "Account", Icon: AlertTriangle, danger: true },
];

interface SettingsNavProps {
  activeSection: SettingsSectionId;
  onSelectSection: (id: SettingsSectionId) => void;
}

export function SettingsNav({
  activeSection,
  onSelectSection,
}: SettingsNavProps) {
  function handleSelect(id: SettingsSectionId) {
    onSelectSection(id);
    if (typeof document !== "undefined") {
      const el = document.getElementById(`settings-${id}`);
      if (el && typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  }

  return (
    <nav aria-label="Settings sections" className="lg:sticky lg:top-24">
      <div className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0">
        {SETTINGS_NAV_ITEMS.map(({ id, label, Icon, danger }) => {
          const isActive = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={isActive ? "true" : undefined}
              onClick={() => handleSelect(id)}
              className={`inline-flex shrink-0 items-center gap-2.5 rounded-[var(--radius-lg)] px-3.5 py-2 text-left text-xs font-medium transition-colors duration-[var(--duration-fast)] lg:w-full lg:text-sm ${
                isActive
                  ? danger
                    ? "bg-[var(--color-error-bg)] text-[var(--color-error-text)]"
                    : "bg-[var(--color-accent-subtle)] text-[var(--color-accent-primary)]"
                  : danger
                    ? "text-[var(--color-error-text)]/80 hover:bg-[var(--color-error-bg)]/60"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-muted)] hover:text-[var(--color-text-primary)]"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
