"use client";

import { useState, type FormEvent } from "react";
import { Sparkles } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { FormField, Input, Select } from "@/components/ui/Input";
import { formatDateOnly, formatMoney } from "@/lib/format";
import type { UserPreferences } from "@/types/auth";

export const COMMON_TIMEZONES = [
  "Asia/Kolkata",
  "UTC",
  "America/New_York",
  "America/Los_Angeles",
  "Europe/London",
  "Asia/Singapore",
  "Australia/Sydney",
];

export const COMMON_LOCALES: Array<{ value: string; label: string }> = [
  { value: "en-IN", label: "English (India) · en-IN" },
  { value: "en-US", label: "English (US) · en-US" },
  { value: "en-GB", label: "English (UK) · en-GB" },
  { value: "en-SG", label: "English (Singapore) · en-SG" },
  { value: "en-AU", label: "English (Australia) · en-AU" },
  { value: "hi-IN", label: "Hindi (India) · hi-IN" },
];

const CURRENCY_RE = /^[A-Za-z]{3}$/;

interface PreferencesSectionProps {
  prefs: UserPreferences;
  savedPrefs: UserPreferences;
  saving: boolean;
  onChange: (updater: (prev: UserPreferences) => UserPreferences) => void;
  onResetRegional: () => void;
  onSave: () => Promise<void>;
}

export function PreferencesSection({
  prefs,
  savedPrefs,
  saving,
  onChange,
  onResetRegional,
  onSave,
}: PreferencesSectionProps) {
  const [currencyError, setCurrencyError] = useState<string | undefined>(
    undefined,
  );

  const regionalDirty =
    prefs.timezone !== savedPrefs.timezone ||
    prefs.currency_code !== savedPrefs.currency_code ||
    prefs.locale !== savedPrefs.locale ||
    prefs.date_format !== savedPrefs.date_format ||
    prefs.ai_auto_extract_enabled !== savedPrefs.ai_auto_extract_enabled;

  const hasCustomTimezone =
    Boolean(prefs.timezone) && !COMMON_TIMEZONES.includes(prefs.timezone);
  const hasCustomLocale =
    Boolean(prefs.locale) &&
    !COMMON_LOCALES.some((item) => item.value === prefs.locale);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanedCurrency = prefs.currency_code.trim().toUpperCase();
    if (!CURRENCY_RE.test(cleanedCurrency)) {
      setCurrencyError("Enter a valid 3-letter ISO currency code (e.g. INR, USD).");
      return;
    }
    setCurrencyError(undefined);
    await onSave();
  }

  return (
    <Card
      id="settings-preferences"
      role="region"
      padding="lg"
      aria-labelledby="preferences-heading"
    >
      <CardHeader className="border-b border-[var(--color-border-subtle)] pb-4">
        <CardTitle id="preferences-heading">Personal Preferences</CardTitle>
        <CardDescription>
          Regional formatting for dates, currency, timezones, and document automation.
        </CardDescription>
      </CardHeader>

      <form noValidate onSubmit={handleSubmit} className="mt-5 space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Timezone" htmlFor="pref-tz">
            <Select
              id="pref-tz"
              value={prefs.timezone}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, timezone: e.target.value }))
              }
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
              {hasCustomTimezone && (
                <option value={prefs.timezone}>{prefs.timezone}</option>
              )}
            </Select>
          </FormField>

          <FormField label="Locale" htmlFor="pref-locale">
            <Select
              id="pref-locale"
              value={prefs.locale}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, locale: e.target.value }))
              }
            >
              {COMMON_LOCALES.map((loc) => (
                <option key={loc.value} value={loc.value}>
                  {loc.label}
                </option>
              ))}
              {hasCustomLocale && (
                <option value={prefs.locale}>{prefs.locale}</option>
              )}
            </Select>
          </FormField>

          <FormField
            label="Default Currency"
            htmlFor="pref-curr"
            error={currencyError}
          >
            <Input
              id="pref-curr"
              type="text"
              maxLength={3}
              hasError={Boolean(currencyError)}
              value={prefs.currency_code}
              onChange={(e) => {
                setCurrencyError(undefined);
                onChange((prev) => ({
                  ...prev,
                  currency_code: e.target.value.toUpperCase(),
                }));
              }}
              className="uppercase"
            />
          </FormField>

          <FormField label="Date Format" htmlFor="pref-date">
            <Select
              id="pref-date"
              value={prefs.date_format}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, date_format: e.target.value }))
              }
            >
              <option value="DD/MM/YYYY">DD/MM/YYYY</option>
              <option value="MM/DD/YYYY">MM/DD/YYYY</option>
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
            </Select>
          </FormField>
        </div>

        <div className="rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] px-4 py-3 text-xs text-[var(--color-text-secondary)]">
          <span className="font-semibold text-[var(--color-text-primary)]">
            Format preview:{" "}
          </span>
          <span className="tabular-nums">
            {formatMoney(
              "12500.50",
              CURRENCY_RE.test(prefs.currency_code) ? prefs.currency_code : "INR",
              prefs.locale,
            )}
          </span>
          {" · "}
          <span>
            {formatDateOnly("2026-12-25", { date_format: prefs.date_format })}
          </span>
          {" · "}
          <span>{prefs.timezone}</span>
        </div>

        <label
          htmlFor="pref-ai-extract"
          className="flex cursor-pointer items-center justify-between gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] px-4 py-3 text-sm text-[var(--color-text-primary)]"
        >
          <span className="flex items-center gap-2.5">
            <Sparkles
              className="h-4 w-4 shrink-0 text-[var(--color-warning-solid)]"
              aria-hidden="true"
            />
            <span>Automatic AI extraction on document upload</span>
          </span>
          <input
            id="pref-ai-extract"
            type="checkbox"
            checked={prefs.ai_auto_extract_enabled}
            onChange={(e) =>
              onChange((prev) => ({
                ...prev,
                ai_auto_extract_enabled: e.target.checked,
              }))
            }
            className="h-4 w-4 accent-[var(--color-accent-primary)]"
          />
        </label>

        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--color-border-subtle)] pt-4">
          <Button
            type="button"
            variant="outline"
            disabled={saving || !regionalDirty}
            onClick={() => {
              setCurrencyError(undefined);
              onResetRegional();
            }}
          >
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            {saving ? "Saving..." : "Save Preferences"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
