import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("API URL environment resolution", () => {
  const originalApiUrl = process.env.NEXT_PUBLIC_API_URL;

  beforeEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    if (originalApiUrl === undefined) {
      delete process.env.NEXT_PUBLIC_API_URL;
    } else {
      process.env.NEXT_PUBLIC_API_URL = originalApiUrl;
    }
    vi.unstubAllGlobals();
  });

  it("uses NEXT_PUBLIC_API_URL for api-client requests instead of falling back to localhost:8000", async () => {
    process.env.NEXT_PUBLIC_API_URL = "http://127.0.0.1:8001/";

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          user: { id: "u1", email: "user@example.com" },
          email_verification_required: true,
          message: "Check your email.",
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { env } = await import("@/lib/env");
    const { authApi, resolveSignedUrl } = await import("@/lib/api-client");

    expect(env.apiUrl).toBe("http://127.0.0.1:8001");
    expect(env.apiUrl).not.toContain("localhost:8000");

    await authApi.register({
      email: "user@example.com",
      password: "Password123!",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8001/api/v1/auth/register");
    expect(
      resolveSignedUrl({
        url: "/api/v1/documents/doc-1/content?sig=abc",
        expires_in: 120,
        storage_backend: "local",
      }),
    ).toBe("http://127.0.0.1:8001/api/v1/documents/doc-1/content?sig=abc");
  });

  it("uses NEXT_PUBLIC_API_URL for refreshSession", async () => {
    process.env.NEXT_PUBLIC_API_URL = "http://127.0.0.1:8001";

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ access_token: "tok-123" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { refreshSession } = await import("@/lib/api-client");
    const result = await refreshSession();

    expect(result?.access_token).toBe("tok-123");
    expect(fetchMock).toHaveBeenCalledWith("http://127.0.0.1:8001/api/v1/auth/refresh", {
      method: "POST",
      credentials: "include",
    });
  });

  it("falls back to http://localhost:8000 only when NEXT_PUBLIC_API_URL is unset or blank", async () => {
    delete process.env.NEXT_PUBLIC_API_URL;
    const { env: unsetEnv, resolveApiUrl } = await import("@/lib/env");

    expect(unsetEnv.apiUrl).toBe("http://localhost:8000");
    expect(resolveApiUrl("")).toBe("http://localhost:8000");
    expect(resolveApiUrl("   ")).toBe("http://localhost:8000");
  });
});
