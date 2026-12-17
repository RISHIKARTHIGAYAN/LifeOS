"use client";

import { useEffect, useState } from "react";
import { Check, Info, Palette, Sparkles } from "lucide-react";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";

export function AppearanceSection() {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mq.matches);
    const handler = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
    };
    mq.addEventListener?.("change", handler);
    return () => mq.removeEventListener?.("change", handler);
  }, []);

  return (
    <Card
      id="settings-appearance"
      role="region"
      padding="lg"
      aria-labelledby="appearance-heading"
    >
      <CardHeader className="border-b border-[var(--color-border-subtle)] pb-4">
        <CardTitle id="appearance-heading">Appearance</CardTitle>
        <CardDescription>
          Current visual theme and accessibility motion behavior.
        </CardDescription>
      </CardHeader>

      <div className="mt-5 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex items-start justify-between gap-3 rounded-[var(--radius-lg)] border-2 border-[var(--color-accent-primary)] bg-[var(--color-accent-subtle)]/35 p-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Palette
                  className="h-4 w-4 text-[var(--color-accent-primary)]"
                  aria-hidden="true"
                />
                <span className="text-sm font-semibold text-[var(--color-text-primary)]">
                  Light (Hybrid Premium)
                </span>
              </div>
              <p className="text-xs text-[var(--color-text-secondary)]">
                Active design system with crisp surfaces and restrained indigo accents.
              </p>
            </div>
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent-primary)] text-[var(--color-text-on-accent)]">
              <Check className="h-3 w-3" aria-hidden="true" />
            </span>
          </div>

          <div className="flex items-start justify-between gap-3 rounded-[var(--radius-lg)] border border-dashed border-[var(--color-border-strong)] bg-[var(--color-bg-subtle)] p-4 opacity-80">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Sparkles
                  className="h-4 w-4 text-[var(--color-text-muted)]"
                  aria-hidden="true"
                />
                <span className="text-sm font-medium text-[var(--color-text-secondary)]">
                  Dark &amp; System Themes
                </span>
              </div>
              <p className="text-xs text-[var(--color-text-muted)]">
                Planned future capability — not yet supported across all LifeOS screens.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] px-4 py-3 text-xs text-[var(--color-text-secondary)]">
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-info-solid)]"
            aria-hidden="true"
          />
          <div>
            <span className="font-medium text-[var(--color-text-primary)]">
              Reduced motion:{" "}
            </span>
            <span>
              {prefersReducedMotion
                ? "Active (detected from your operating system/browser settings)."
                : "Following your operating system/browser motion preference."}
            </span>
          </div>
        </div>
      </div>
    </Card>
  );
}
