

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ForgotPasswordPage from "@/app/forgot-password/page";
import LandingPage from "@/app/page";
import ResetPasswordPage from "@/app/reset-password/page";
import VerifyEmailPage from "@/app/verify-email/page";
import { AuthForm } from "@/components/auth/AuthForm";
import {
  apiRequest,
  authApi,
  clearAuthSession,
  getAccessToken,
  refreshSession,
  setAccessToken,
} from "@/lib/api-client";

const replaceMock = vi.fn();
let mockTokenParam = "verify-token-1234567890";

function headerValue(init: RequestInit | undefined, name: string): string | null {
  const headers = init?.headers;
  if (!headers) return null;
  if (headers instanceof Headers) {
    return headers.get(name);
  }
  if (Array.isArray(headers)) {
    const match = (headers as [string, string][]).find(
      ([key]) => key.toLowerCase() === name.toLowerCase(),
    );
    return match ? match[1] : null;
  }
  const record = headers as Record<string, string>;
  const key = Object.keys(record).find((entry) => entry.toLowerCase() === name.toLowerCase());
  return key ? (record[key] ?? null) : null;
}

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: replaceMock,
    push: vi.fn(),
  }),
  useSearchParams: () => ({
    get: (key: string) => (key === "token" ? mockTokenParam : null),
  }),
}));

describe("Self-managed authentication UI and API client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearAuthSession();
    vi.restoreAllMocks();
  });

  it("renders the LifeOS landing page promise, preview, workflow, and links", () => {
    render(<LandingPage />);
    expect(
      screen.getByRole("heading", { name: /Your life\. Organised\. Automatically\./i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Product preview \(sample data\)/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /How LifeOS works/i })).toBeInTheDocument();
    expect(screen.getByText(/Private Document Vault/i)).toBeInTheDocument();
    expect(screen.getByText(/Human-in-the-Loop AI/i)).toBeInTheDocument();
    expect(screen.getByText(/Calm Daily Clarity/i)).toBeInTheDocument();
    expect(screen.getByText(/Privacy-First Architecture/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Get started/i })).toHaveAttribute(
      "href",
      "/login?mode=signup",
    );
    expect(screen.getAllByRole("link", { name: /Create free account/i })[0]).toHaveAttribute(
      "href",
      "/login?mode=signup",
    );
  });

  it("renders email/password sign-in without Google OAuth or Supabase notices", () => {
    render(<AuthForm initialMode="signin" />);
    expect(screen.getByRole("heading", { name: /Welcome back/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Password/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Forgot password\?/i })).toHaveAttribute(
      "href",
      "/forgot-password",
    );
    expect(screen.queryByText(/Continue with Google/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Supabase/i)).not.toBeInTheDocument();
  });

  it("signs in via backend API, stores token in memory only, and redirects", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          access_token: "jwt-access-1",
          token_type: "bearer",
          expires_in: 900,
          user: { id: "u1", email: "aarav@example.com" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<AuthForm initialMode="signin" />);
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: "aarav@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: "StrongPassword1!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Sign in/i }));

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/dashboard");
    });
    expect(getAccessToken()).toBe("jwt-access-1");
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/auth/login"),
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("supports registration requiring email verification", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          message: "Account created. Please verify your email.",
          email_verification_required: true,
          user: { id: "u1", email: "new@example.com" },
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<AuthForm initialMode="signup" />);
    fireEvent.change(screen.getByLabelText(/Full name/i), {
      target: { value: "Aarav Sharma" },
    });
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: "new@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: "StrongPassword1!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create account/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Account created\. Please verify your email\./i),
      ).toBeInTheDocument();
    });
  });

  it("shows friendly network error with aria-hidden icon when API is unreachable", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new TypeError("Failed to fetch"));

    render(<AuthForm initialMode="signup" />);
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: "new@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: "StrongPassword1!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create account/i }));

    await waitFor(() => {
      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent(/Unable to reach the LifeOS API server/i);
      expect(alert).not.toHaveTextContent(/Failed to fetch/i);
      expect(alert.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    });
  });

  it("deduplicates concurrent refresh calls and retries 401 once", async () => {
    setAccessToken("expired-token");
    let refreshCalls = 0;
    let taskCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/refresh")) {
        refreshCalls += 1;
        return new Response(
          JSON.stringify({
            access_token: "fresh-token",
            token_type: "bearer",
            expires_in: 900,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/api/v1/tasks")) {
        taskCalls += 1;
        return new Response(JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Expired" } }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const [r1, r2] = await Promise.all([refreshSession(), refreshSession()]);
    expect(refreshCalls).toBe(1);
    expect(r1?.access_token).toBe("fresh-token");
    expect(r2?.access_token).toBe("fresh-token");

    const refreshCallsBeforeProtectedRequest = refreshCalls;
    const taskCallsBeforeProtectedRequest = taskCalls;

    // The protected request refreshes exactly once, retries exactly once, then stops.
    await expect(apiRequest("/api/v1/tasks")).rejects.toThrow(/Expired/i);
    expect(refreshCalls - refreshCallsBeforeProtectedRequest).toBe(1);
    expect(taskCalls - taskCallsBeforeProtectedRequest).toBe(2);
    expect(getAccessToken()).toBeNull();
  });

  it("clears in-memory token on logout", async () => {
    setAccessToken("active-token");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(null, { status: 204 }));
    await authApi.logout();
    expect(getAccessToken()).toBeNull();
  });

  it("renders forgot-password, reset-password, and verify-email pages", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(JSON.stringify({ message: "Done." }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );

    mockTokenParam = "reset-or-verify-token-123456";
    render(<ForgotPasswordPage />);
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: "user@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Send reset link/i }));
    await waitFor(() => expect(screen.getByText("Done.")).toBeInTheDocument());

    render(<ResetPasswordPage />);
    fireEvent.change(screen.getByLabelText(/^New password$/i), {
      target: { value: "NewPass123!" },
    });
    fireEvent.change(screen.getByLabelText(/^Confirm new password$/i), {
      target: { value: "NewPass123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Reset password/i }));
    await waitFor(() => expect(screen.getAllByText("Done.").length).toBeGreaterThanOrEqual(2));

    render(<VerifyEmailPage />);
    await waitFor(() => expect(screen.getAllByText("Done.").length).toBeGreaterThanOrEqual(3));
  });

  it("excludes auth, API, and signed URLs from service worker caching", () => {
    const swSource = readFileSync(resolve(process.cwd(), "public/sw.js"), "utf-8");
    expect(swSource).toContain('url.pathname.startsWith("/api/")');
    expect(swSource).toContain('url.pathname.includes("/auth/")');
    expect(swSource).toContain('request.headers.has("Authorization")');
    expect(swSource).toContain('url.searchParams.has("sig")');
    expect(swSource).toContain("CLEAR_CACHES");
    expect(swSource).toContain("no-store");
  });
  it("handles missing access token + successful refresh", async () => {
    clearAuthSession();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/refresh")) {
        return new Response(JSON.stringify({ access_token: "fresh-token", token_type: "bearer", expires_in: 900 }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url.endsWith("/api/v1/tasks")) {
        return new Response(JSON.stringify({ id: "t1", title: "Test Task" }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    const result = await apiRequest("/api/v1/tasks");
    expect(result).not.toBeNull();
    expect(getAccessToken()).toBe("fresh-token");

    const protectedCall = fetchMock.mock.calls.find(([input]) =>
      String(input).endsWith("/api/v1/tasks"),
    );
    expect(protectedCall).toBeDefined();
    expect(headerValue(protectedCall?.[1], "Authorization")).toBe("Bearer fresh-token");
  });
  it("handles missing access token + failed refresh", async () => {
    clearAuthSession();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/refresh")) {
        return new Response(JSON.stringify({ error: "invalid_token" }), { status: 401 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    await expect(apiRequest("/api/v1/tasks")).rejects.toThrow("Authentication required");

    const requestedUrls = fetchMock.mock.calls.map(([input]) => String(input));
    expect(requestedUrls.filter((url) => url.endsWith("/api/v1/auth/refresh"))).toHaveLength(1);
    expect(requestedUrls.some((url) => url.endsWith("/api/v1/tasks"))).toBe(false);
    expect(getAccessToken()).toBeNull();
  });

  it("handles multiple concurrent protected requests with missing access tokens", async () => {
    clearAuthSession();
    let refreshCalls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/refresh")) {
        refreshCalls += 1;
        return new Response(JSON.stringify({ access_token: "fresh-token", token_type: "bearer", expires_in: 900 }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url.endsWith("/api/v1/tasks")) {
        return new Response(JSON.stringify({ id: "t1" }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    const [r1, r2, r3] = await Promise.all([apiRequest("/api/v1/tasks"), apiRequest("/api/v1/tasks"), apiRequest("/api/v1/tasks")]);
    expect(refreshCalls).toBe(1);
    expect(r1).not.toBeNull();
    expect(r2).not.toBeNull();
    expect(r3).not.toBeNull();
    expect(getAccessToken()).toBe("fresh-token");
  });
  it("handles expired access token with existing refresh/retry behavior", async () => {
    setAccessToken("expired-token");
    let refreshCalls = 0;
    let taskCallCount = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/refresh")) {
        refreshCalls += 1;
        return new Response(JSON.stringify({ access_token: "fresh-token", token_type: "bearer", expires_in: 900 }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url.endsWith("/api/v1/tasks")) {
        taskCallCount += 1;
        if (taskCallCount === 1) {
          return new Response(JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Expired" } }), { status: 401, headers: { "Content-Type": "application/json" } });
        }
        return new Response(JSON.stringify({ id: "t1" }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    await expect(apiRequest("/api/v1/tasks")).resolves.toEqual({ id: "t1" });
    expect(refreshCalls).toBe(1);
    expect(taskCallCount).toBe(2);
});
  it("login and refresh endpoints do not recursively refresh", async () => {
    clearAuthSession();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/login")) {
        return new Response(JSON.stringify({ access_token: "login-token", token_type: "bearer", expires_in: 900 }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url.endsWith("/api/v1/auth/refresh")) {
        return new Response(JSON.stringify({ access_token: "refreshed-token", token_type: "bearer", expires_in: 900 }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    const countCalls = (suffix: string) =>
      fetchMock.mock.calls.filter(([input]) => String(input).endsWith(suffix)).length;

    const loginResult = await authApi.login({ email: "test@example.com", password: "password123" });
    expect(loginResult.access_token).toBe("login-token");
    expect(getAccessToken()).toBe("login-token");
    expect(countCalls("/api/v1/auth/login")).toBe(1);
    expect(countCalls("/api/v1/auth/refresh")).toBe(0);

    const refreshed = await authApi.refresh();
    expect(refreshed?.access_token).toBe("refreshed-token");
    expect(countCalls("/api/v1/auth/refresh")).toBe(1);
  });
  it("no unauthenticated protected fetch after refresh failure", async () => {
    clearAuthSession();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/refresh")) {
        clearAuthSession();
        return new Response(JSON.stringify({ error: "invalid_token" }), { status: 401 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    await expect(apiRequest("/api/v1/tasks")).rejects.toThrow("Authentication required");
    expect(getAccessToken()).toBeNull();
  });
});
