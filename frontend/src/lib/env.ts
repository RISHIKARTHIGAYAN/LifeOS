const rawApiUrl = process.env.NEXT_PUBLIC_API_URL;

/**
 * Resolve the frontend API base URL from `NEXT_PUBLIC_API_URL`, stripping
 * trailing slashes and falling back to localhost:8000 only when unset/blank.
 */
export function resolveApiUrl(configuredUrl: string | undefined = rawApiUrl): string {
  const trimmed = configuredUrl?.trim();
  if (trimmed) {
    return trimmed.replace(/\/+$/, "");
  }
  return "http://localhost:8000";
}

export const env = {
  apiUrl: resolveApiUrl(),
} as const;
