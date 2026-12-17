"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlarmClock,
  Bell,
  Calendar,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  FileText,
  LayoutDashboard,
  Receipt,
  Settings,
  X,
} from "lucide-react";

const navGroups = [
  {
    label: "Core Operations",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/tasks", label: "Tasks", icon: CheckSquare },
      { href: "/reminders", label: "Reminders", icon: AlarmClock },
    ],
  },
  {
    label: "Personal Finances",
    items: [{ href: "/bills", label: "Bills & Subscriptions", icon: Receipt }],
  },
  {
    label: "Personal Workspace",
    items: [
      { href: "/vault", label: "Document Vault", icon: FileText },
      { href: "/calendar", label: "Calendar", icon: Calendar },
      { href: "/notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    label: "Preferences",
    items: [{ href: "/settings", label: "Settings", icon: Settings }],
  },
];

interface SidebarProps {
  open: boolean;
  collapsed: boolean;
  onClose: () => void;
  onToggleCollapse: () => void;
}

export function Sidebar({
  open,
  collapsed,
  onClose,
  onToggleCollapse,
}: SidebarProps) {
  const pathname = usePathname();

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/30 backdrop-blur-xs lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside
        aria-label="Sidebar navigation"
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-[var(--color-border-default)] bg-[var(--color-bg-surface)] transition-[width,transform] duration-[var(--duration-normal)] ease-[var(--ease-standard)] lg:static lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        } ${collapsed ? "w-60 lg:w-[4.25rem]" : "w-60"}`}
      >
        <div
          className={`flex h-16 items-center border-b border-[var(--color-border-subtle)] ${
            collapsed ? "justify-between px-4 lg:justify-center lg:px-2" : "justify-between px-4"
          }`}
        >
          <Link
            href="/dashboard"
            onClick={onClose}
            title={collapsed ? "LifeOS" : undefined}
            className="flex items-center gap-2.5 rounded-[var(--radius-md)]"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent-primary)] text-sm font-semibold text-[var(--color-text-on-accent)] shadow-[var(--shadow-xs)]">
              L
            </span>
            <span
              className={`text-base font-semibold tracking-tight text-[var(--color-text-primary)] ${
                collapsed ? "lg:hidden" : ""
              }`}
            >
              LifeOS
            </span>
          </Link>

          <button
            type="button"
            onClick={onClose}
            className="rounded-[var(--radius-md)] p-1.5 text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-muted)] hover:text-[var(--color-text-primary)] lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4" aria-label="Primary">
          {navGroups.map((group) => (
            <div key={group.label} className="space-y-1">
              <p
                className={`px-2.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-subtle)] ${
                  collapsed ? "lg:sr-only" : ""
                }`}
              >
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isCurrent =
                    pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onClose}
                        title={collapsed ? item.label : undefined}
                        aria-label={collapsed ? item.label : undefined}
                        aria-current={isCurrent ? "page" : undefined}
                        className={`group flex items-center rounded-[var(--radius-md)] px-2.5 py-2 text-sm font-medium transition-colors duration-[var(--duration-fast)] ${
                          collapsed ? "lg:justify-center lg:px-0" : "gap-3"
                        } ${
                          isCurrent
                            ? "bg-[var(--color-accent-subtle)] text-[var(--color-accent-primary)]"
                            : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-muted)] hover:text-[var(--color-text-primary)]"
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            isCurrent
                              ? "text-[var(--color-accent-primary)]"
                              : "text-[var(--color-text-muted)] group-hover:text-[var(--color-text-primary)]"
                          }`}
                          aria-hidden="true"
                        />
                        <span className={collapsed ? "lg:hidden" : "truncate"}>
                          {item.label}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="hidden border-t border-[var(--color-border-subtle)] p-2.5 lg:block">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={`flex w-full items-center rounded-[var(--radius-md)] px-2.5 py-2 text-xs font-medium text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-muted)] hover:text-[var(--color-text-primary)] ${
              collapsed ? "justify-center" : "justify-between"
            }`}
          >
            {!collapsed && <span>Collapse</span>}
            {collapsed ? (
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </aside>
    </>
  );
}
