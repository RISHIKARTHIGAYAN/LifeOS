"use client";

import { Download, Lock, ShieldCheck, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";

interface DataPrivacySectionProps {
  exporting: boolean;
  onExport: (format: "zip" | "json") => Promise<void>;
}

export function DataPrivacySection({
  exporting,
  onExport,
}: DataPrivacySectionProps) {
  return (
    <Card
      id="settings-privacy"
      role="region"
      padding="lg"
      aria-labelledby="privacy-heading"
    >
      <CardHeader className="border-b border-[var(--color-border-subtle)] pb-4">
        <CardTitle id="privacy-heading">Data &amp; Privacy</CardTitle>
        <CardDescription>
          Export a complete copy of your records and understand how LifeOS protects your data.
        </CardDescription>
      </CardHeader>

      <div className="mt-5 space-y-5">
        <div>
          <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
            Export Your Data
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[var(--color-text-secondary)]">
            Includes your profile, preferences, tasks, reminders, bills, payment history,
            calendar events, notifications, and (in ZIP format) your uploaded vault documents.
            Downloads are generated through short-lived, signed private URLs.
          </p>
          <div className="mt-3.5 flex flex-wrap gap-2.5">
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={exporting}
              onClick={() => void onExport("zip")}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {exporting ? "Preparing..." : "Export ZIP (Data + Documents)"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={exporting}
              onClick={() => void onExport("json")}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export JSON Only
            </Button>
          </div>
        </div>

        <div className="grid gap-3 border-t border-[var(--color-border-subtle)] pt-5 sm:grid-cols-3">
          <div className="rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--color-text-primary)]">
              <Lock
                className="h-3.5 w-3.5 text-[var(--color-success-solid)]"
                aria-hidden="true"
              />
              Private Storage
            </div>
            <p className="mt-1.5 text-xs text-[var(--color-text-muted)]">
              Uploaded files are stored privately per user. LifeOS never creates public document URLs.
            </p>
          </div>

          <div className="rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--color-text-primary)]">
              <ShieldCheck
                className="h-3.5 w-3.5 text-[var(--color-accent-primary)]"
                aria-hidden="true"
              />
              Signed Access
            </div>
            <p className="mt-1.5 text-xs text-[var(--color-text-muted)]">
              Previews and exports use expiring, owner-verified signed links without exposing storage paths.
            </p>
          </div>

          <div className="rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--color-text-primary)]">
              <Sparkles
                className="h-3.5 w-3.5 text-[var(--color-warning-solid)]"
                aria-hidden="true"
              />
              Confirmed AI Actions
            </div>
            <p className="mt-1.5 text-xs text-[var(--color-text-muted)]">
              AI extraction output is held for review and never creates bills, tasks, or reminders automatically.
            </p>
          </div>
        </div>
      </div>
    </Card>
  );
}
