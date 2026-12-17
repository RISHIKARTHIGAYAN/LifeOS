"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Mail, Pencil, ShieldAlert, User } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { FormField, Input } from "@/components/ui/Input";
import { formatDateTimeInTz } from "@/lib/format";
import type { UserPreferences, UserProfile } from "@/types/auth";

interface ProfileSectionProps {
  profile: UserProfile | null;
  prefs?: Pick<UserPreferences, "timezone" | "locale">;
  saving: boolean;
  resendingVerification: boolean;
  onSaveProfile: (fullName: string) => Promise<boolean>;
  onResendVerification?: () => Promise<void>;
}

export function ProfileSection({
  profile,
  prefs,
  saving,
  resendingVerification,
  onSaveProfile,
  onResendVerification,
}: ProfileSectionProps) {
  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [fieldError, setFieldError] = useState<string | undefined>(undefined);

  useEffect(() => {
    setFullName(profile?.full_name ?? "");
  }, [profile?.full_name]);

  const savedName = (profile?.full_name ?? "").trim();
  const trimmedName = fullName.trim();
  const isDirty = trimmedName !== savedName;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldError(undefined);

    if (!trimmedName) {
      setFieldError("Full name cannot be empty.");
      return;
    }
    if (trimmedName.length > 120) {
      setFieldError("Full name must be 120 characters or fewer.");
      return;
    }
    if (!isDirty) {
      setEditing(false);
      return;
    }

    const ok = await onSaveProfile(trimmedName);
    if (ok) {
      setEditing(false);
    }
  }

  function handleCancel() {
    setFullName(profile?.full_name ?? "");
    setFieldError(undefined);
    setEditing(false);
  }

  const displayName = profile?.full_name?.trim() || "Not set";
  const initials = (profile?.full_name?.trim() || profile?.email || "U")
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <Card
      id="settings-profile"
      role="region"
      padding="lg"
      aria-labelledby="profile-heading"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border-subtle)] pb-4">
        <CardHeader>
          <CardTitle id="profile-heading">Profile</CardTitle>
          <CardDescription>
            Your account identity and verification details.
          </CardDescription>
        </CardHeader>

        {profile && !editing && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setFieldError(undefined);
              setFullName(profile.full_name ?? "");
              setEditing(true);
            }}
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            Edit Profile
          </Button>
        )}
      </div>

      {!profile ? (
        <div className="mt-4 rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] p-4 text-xs text-[var(--color-text-muted)]">
          Profile details could not be loaded in this view.
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          <div className="flex flex-wrap items-center gap-4">
            <span
              aria-hidden="true"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent-subtle)] text-sm font-semibold text-[var(--color-accent-primary)]"
            >
              {initials || <User className="h-5 w-5" />}
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-[var(--color-text-primary)]">
                  {displayName}
                </p>
                {profile.email_verified ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-success-border)] bg-[var(--color-success-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-success-text)]">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    Verified
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-warning-text)]">
                    <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                    Verification pending
                  </span>
                )}
              </div>
              <p className="flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)]">
                <Mail className="h-3.5 w-3.5 text-[var(--color-text-muted)]" aria-hidden="true" />
                <span>{profile.email}</span>
              </p>
              <p className="text-xs text-[var(--color-text-muted)]">
                Member since {formatDateTimeInTz(profile.created_at, prefs, false)} · Role:{" "}
                <span className="capitalize">{profile.role}</span>
              </p>
            </div>
          </div>

          {!profile.email_verified && onResendVerification && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)]/50 px-4 py-3 text-xs">
              <span className="text-[var(--color-warning-text)]">
                Verify your email address to ensure uninterrupted access across environments.
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={resendingVerification}
                onClick={() => void onResendVerification()}
              >
                Resend Verification
              </Button>
            </div>
          )}

          {editing && (
            <form
              noValidate
              onSubmit={handleSubmit}
              className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border-default)] bg-[var(--color-bg-subtle)] p-4"
            >
              <FormField
                label="Full Name"
                htmlFor="profile-full-name"
                error={fieldError}
                hint="Displayed in your workspace greeting and account header."
              >
                <Input
                  id="profile-full-name"
                  type="text"
                  maxLength={120}
                  hasError={Boolean(fieldError)}
                  value={fullName}
                  onChange={(e) => {
                    setFieldError(undefined);
                    setFullName(e.target.value);
                  }}
                  placeholder="Enter your full name"
                />
              </FormField>

              <FormField
                label="Email Address"
                htmlFor="profile-email"
                hint="Email changes are not supported directly from settings."
              >
                <Input
                  id="profile-email"
                  type="email"
                  value={profile.email}
                  disabled
                  readOnly
                />
              </FormField>

              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={saving}
                  onClick={handleCancel}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={saving}
                  disabled={!isDirty}
                >
                  {saving ? "Saving..." : "Save Profile"}
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </Card>
  );
}
