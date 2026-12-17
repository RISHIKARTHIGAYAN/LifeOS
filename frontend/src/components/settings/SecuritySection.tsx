"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, LogOut, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { FormField, Input } from "@/components/ui/Input";

const HAS_LETTER_RE = /[A-Za-z]/;
const HAS_DIGIT_OR_SYMBOL_RE = /[0-9!@#$%^&*()_+\-=\[\]{};':"\\|,.<>/?`~]/;

interface SecuritySectionProps {
  changingPassword: boolean;
  signingOut: boolean;
  signingOutAll: boolean;
  onChangePassword: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<boolean>;
  onSignOut: () => Promise<void>;
  onSignOutAll: () => Promise<void>;
}

export function SecuritySection({
  changingPassword,
  signingOut,
  signingOutAll,
  onChangePassword,
  onSignOut,
  onSignOutAll,
}: SecuritySectionProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    current?: string;
    next?: string;
    confirm?: string;
  }>({});

  const hasLength = newPassword.length >= 8 && newPassword.length <= 128;
  const hasLetter = HAS_LETTER_RE.test(newPassword);
  const hasDigitOrSymbol = HAS_DIGIT_OR_SYMBOL_RE.test(newPassword);
  const matchesConfirm =
    confirmNewPassword.length > 0 && newPassword === confirmNewPassword;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (changingPassword) return;

    const errors: typeof fieldErrors = {};
    if (!currentPassword) {
      errors.current = "Current password is required.";
    }
    if (!hasLength || !hasLetter || !hasDigitOrSymbol) {
      errors.next =
        "Password must be 8–128 characters with at least one letter and one number or symbol.";
    }
    if (newPassword !== confirmNewPassword) {
      errors.confirm = "New passwords do not match.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    const ok = await onChangePassword(currentPassword, newPassword);
    if (ok) {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
    }
  }

  return (
    <Card
      id="settings-security"
      role="region"
      padding="lg"
      aria-labelledby="security-heading"
    >
      <CardHeader className="border-b border-[var(--color-border-subtle)] pb-4">
        <div className="flex items-center gap-2">
          <ShieldCheck
            className="h-4 w-4 text-[var(--color-accent-primary)]"
            aria-hidden="true"
          />
          <CardTitle id="security-heading">Security &amp; Sessions</CardTitle>
        </div>
        <CardDescription>
          Update your password and manage active authentication sessions.
        </CardDescription>
      </CardHeader>

      <div className="mt-5 space-y-6">
        <form noValidate onSubmit={handleSubmit} className="space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
              Change Password
            </h3>
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
              Changing your password revokes all active sessions and requires signing in again.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <FormField
              label="Current password"
              htmlFor="sec-current-pw"
              error={fieldErrors.current}
            >
              <Input
                id="sec-current-pw"
                type="password"
                aria-label="Current password"
                required
                hasError={Boolean(fieldErrors.current)}
                value={currentPassword}
                onChange={(e) => {
                  setFieldErrors((prev) => ({ ...prev, current: undefined }));
                  setCurrentPassword(e.target.value);
                }}
                placeholder="Current password"
                autoComplete="current-password"
              />
            </FormField>

            <FormField
              label="New password"
              htmlFor="sec-new-pw"
              error={fieldErrors.next}
            >
              <Input
                id="sec-new-pw"
                type="password"
                aria-label="New password"
                required
                minLength={8}
                hasError={Boolean(fieldErrors.next)}
                value={newPassword}
                onChange={(e) => {
                  setFieldErrors((prev) => ({ ...prev, next: undefined }));
                  setNewPassword(e.target.value);
                }}
                placeholder="New password"
                autoComplete="new-password"
              />
            </FormField>

            <FormField
              label="Confirm new password"
              htmlFor="sec-confirm-pw"
              error={fieldErrors.confirm}
            >
              <Input
                id="sec-confirm-pw"
                type="password"
                aria-label="Confirm new password"
                required
                minLength={8}
                hasError={Boolean(fieldErrors.confirm)}
                value={confirmNewPassword}
                onChange={(e) => {
                  setFieldErrors((prev) => ({ ...prev, confirm: undefined }));
                  setConfirmNewPassword(e.target.value);
                }}
                placeholder="Confirm new password"
                autoComplete="new-password"
              />
            </FormField>
          </div>

          <ul
            aria-label="Password requirements"
            className="grid gap-1.5 rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] px-4 py-3 text-xs sm:grid-cols-2"
          >
            {[
              { ok: hasLength, text: "At least 8 characters" },
              { ok: hasLetter, text: "At least one letter" },
              { ok: hasDigitOrSymbol, text: "At least one number or symbol" },
              { ok: matchesConfirm, text: "Confirmation matches new password" },
            ].map((rule) => (
              <li
                key={rule.text}
                className={`flex items-center gap-1.5 ${
                  rule.ok
                    ? "text-[var(--color-success-text)]"
                    : "text-[var(--color-text-muted)]"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{rule.text}</span>
              </li>
            ))}
          </ul>

          <div>
            <Button type="submit" variant="primary" loading={changingPassword}>
              {changingPassword ? "Updating..." : "Update Password"}
            </Button>
          </div>
        </form>

        <div className="border-t border-[var(--color-border-subtle)] pt-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
                Active Sessions
              </h3>
              <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
                Sign out from this browser or revoke all refresh sessions across every device.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={signingOut}
                disabled={signingOutAll}
                onClick={() => void onSignOut()}
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign out
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={signingOutAll}
                disabled={signingOut}
                onClick={() => void onSignOutAll()}
              >
                Sign out all sessions
              </Button>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
