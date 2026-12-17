import { env } from "@/lib/env";
import type {
  ApiErrorPayload,
  AuthTokenResponse,
  MessageResponse,
  RegisterResponse,
  UserProfile,
} from "@/types/auth";
import type {
  Bill,
  BillCreateInput,
  BillPayment,
  BillPaymentCreateInput,
  BillsSummary,
  BillUpdateInput,
  BillWithPaymentResponse,
  CalendarEvent,
  CalendarFeedResponse,
  DashboardSummary,
  DataExportResponse,
  DocumentExtraction,
  DocumentItem,
  DocumentUpdateInput,
  EventCreateInput,
  EventUpdateInput,
  ExtractionConfirmInput,
  ExtractionConfirmResponse,
  ExtractedFields,
  NotificationItem,
  NotificationPreferences,
  NotificationPreferencesUpdateInput,
  PaginatedResponse,
  PushSubscriptionItem,
  Reminder,
  ReminderCreateInput,
  ReminderUpdateInput,
  SettingsPreferencesUpdateInput,
  SignedDownloadUrl,
  Task,
  TaskCreateInput,
  TaskUpdateInput,
  VapidPublicKeyResponse,
} from "@/types/core";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = "API_ERROR") {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
  }
}

let inMemoryAccessToken: string | null = null;
let inflightRefresh: Promise<AuthTokenResponse | null> | null = null;

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function clearAuthSession(): void {
  inMemoryAccessToken = null;
}

export const NON_REFRESHABLE_AUTH_PATHS = new Set([
  "/api/v1/auth/login",
  "/api/v1/auth/register",
  "/api/v1/auth/refresh",
  "/api/v1/auth/verify-email",
  "/api/v1/auth/resend-verification",
  "/api/v1/auth/forgot-password",
  "/api/v1/auth/reset-password",
]);

export async function refreshSession(): Promise<AuthTokenResponse | null> {
  if (inflightRefresh) {
    return inflightRefresh;
  }

  inflightRefresh = (async () => {
    try {
      const response = await fetch(`${env.apiUrl}/api/v1/auth/refresh`, {
        method: "POST",
        credentials: "include",
      });
      if (!response.ok) {
        clearAuthSession();
        return null;
      }
      const data = (await response.json()) as AuthTokenResponse;
      setAccessToken(data.access_token);
      return data;
    } catch {
      clearAuthSession();
      return null;
    } finally {
      inflightRefresh = null;
    }
  })();

  return inflightRefresh;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  _retried = false,
): Promise<T> {
  const token = getAccessToken();
  const headers = new Headers(options.headers);
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  if (!headers.has("Content-Type") && options.body && !isFormData) {
    headers.set("Content-Type", "application/json");
  }

  // If no access token, attempt refresh before sending the request.
  // This handles authentication hydration race conditions and
  // prevents sending unauthenticated protected requests.
  if (!token && !NON_REFRESHABLE_AUTH_PATHS.has(path)) {
    const refreshed = await refreshSession();
    if (refreshed?.access_token) {
      // Retry with the refreshed token; this will set the header below.
      return apiRequest<T>(path, options, true);
    }
    // Refresh failed or returned no token — do not send unauthenticated.
    clearAuthSession();
    throw new ApiClientError(
      "Authentication required. Please log in again.",
      401,
      "AUTH_ERROR",
    );
  }

  if (token || !NON_REFRESHABLE_AUTH_PATHS.has(path)) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${env.apiUrl}${path}`, {
      ...options,
      credentials: options.credentials ?? "include",
      headers,
    });
  } catch {
    throw new ApiClientError(
      "Unable to reach the LifeOS API server. Please ensure the backend is running and try again.",
      0,
      "NETWORK_ERROR",
    );
  }

  if (response.status === 401 && !NON_REFRESHABLE_AUTH_PATHS.has(path)) {
    if (!_retried) {
      const refreshed = await refreshSession();
      if (refreshed?.access_token) {
        return apiRequest<T>(path, options, true);
      }
    }
    clearAuthSession();
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  const parsed = text ? (JSON.parse(text) as unknown) : null;

  if (!response.ok) {
    const errPayload = parsed as ApiErrorPayload | null;
    const message =
      errPayload?.error?.message ?? `Request failed with status ${response.status}`;
    const code = errPayload?.error?.code ?? "API_ERROR";
    throw new ApiClientError(message, response.status, code);
  }

  return parsed as T;
}

function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export const authApi = {
  register: (payload: { email: string; password: string; full_name?: string }) =>
    apiRequest<RegisterResponse>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  login: async (payload: { email: string; password: string }): Promise<AuthTokenResponse> => {
    const data = await apiRequest<AuthTokenResponse>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setAccessToken(data.access_token);
    return data;
  },
  refresh: () => refreshSession(),
  logout: async (): Promise<void> => {
    try {
      await apiRequest<void>("/api/v1/auth/logout", {
        method: "POST",
      });
    } finally {
      clearAuthSession();
    }
  },
  logoutAll: async (): Promise<void> => {
    try {
      await apiRequest<void>("/api/v1/auth/logout-all", {
        method: "POST",
      });
    } finally {
      clearAuthSession();
    }
  },
  verifyEmail: (token: string) =>
    apiRequest<MessageResponse>("/api/v1/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  resendVerification: (email: string) =>
    apiRequest<MessageResponse>("/api/v1/auth/resend-verification", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  forgotPassword: (email: string) =>
    apiRequest<MessageResponse>("/api/v1/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  resetPassword: (payload: { token: string; new_password: string }) =>
    apiRequest<MessageResponse>("/api/v1/auth/reset-password", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  changePassword: async (payload: {
    current_password: string;
    new_password: string;
  }): Promise<MessageResponse> => {
    const res = await apiRequest<MessageResponse>("/api/v1/auth/change-password", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    clearAuthSession();
    return res;
  },
  getMe: () => apiRequest<UserProfile>("/api/v1/auth/me"),
  updateMe: (payload: { full_name?: string }) =>
    apiRequest<UserProfile>("/api/v1/auth/me", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
};

export const dashboardApi = {
  getSummary: (daysAhead = 7) =>
    apiRequest<DashboardSummary>(
      `/api/v1/dashboard/summary${buildQuery({ days_ahead: daysAhead })}`,
    ),
};

export const tasksApi = {
  list: (params: {
    status?: string;
    priority?: string;
    q?: string;
    timeframe?: string;
    sort_by?: string;
    sort_order?: string;
    limit?: number;
    offset?: number;
  } = {}) => apiRequest<PaginatedResponse<Task>>(`/api/v1/tasks${buildQuery(params)}`),
  create: (payload: TaskCreateInput) =>
    apiRequest<Task>("/api/v1/tasks", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  update: (id: string, payload: TaskUpdateInput) =>
    apiRequest<Task>(`/api/v1/tasks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  delete: (id: string) =>
    apiRequest<void>(`/api/v1/tasks/${id}`, {
      method: "DELETE",
    }),
};

export const remindersApi = {
  list: (params: {
    status?: string;
    entity_type?: string;
    limit?: number;
    offset?: number;
  } = {}) => apiRequest<PaginatedResponse<Reminder>>(`/api/v1/reminders${buildQuery(params)}`),
  create: (payload: ReminderCreateInput) =>
    apiRequest<Reminder>("/api/v1/reminders", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  update: (id: string, payload: ReminderUpdateInput) =>
    apiRequest<Reminder>(`/api/v1/reminders/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  snooze: (id: string, payload: { minutes?: number; snoozed_until?: string }) =>
    apiRequest<Reminder>(`/api/v1/reminders/${id}/snooze`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  dismiss: (id: string) =>
    apiRequest<Reminder>(`/api/v1/reminders/${id}/dismiss`, {
      method: "POST",
    }),
  complete: (id: string) =>
    apiRequest<Reminder>(`/api/v1/reminders/${id}/complete`, {
      method: "POST",
    }),
  delete: (id: string) =>
    apiRequest<void>(`/api/v1/reminders/${id}`, {
      method: "DELETE",
    }),
};

export const billsApi = {
  list: (params: {
    status?: string;
    billing_cycle?: string;
    category?: string;
    limit?: number;
    offset?: number;
  } = {}) => apiRequest<PaginatedResponse<Bill>>(`/api/v1/bills${buildQuery(params)}`),
  summary: (daysAhead = 30) =>
    apiRequest<BillsSummary>(`/api/v1/bills/summary${buildQuery({ days_ahead: daysAhead })}`),
  create: (payload: BillCreateInput) =>
    apiRequest<Bill>("/api/v1/bills", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  update: (id: string, payload: BillUpdateInput) =>
    apiRequest<Bill>(`/api/v1/bills/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  delete: (id: string) =>
    apiRequest<void>(`/api/v1/bills/${id}`, {
      method: "DELETE",
    }),
  logPayment: (billId: string, payload: BillPaymentCreateInput) =>
    apiRequest<BillWithPaymentResponse>(`/api/v1/bills/${billId}/payments`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listPayments: (billId: string) =>
    apiRequest<PaginatedResponse<BillPayment>>(`/api/v1/bills/${billId}/payments`),
};

export const documentsApi = {
  list: (params: {
    document_type?: string;
    extraction_status?: string;
    q?: string;
    limit?: number;
    offset?: number;
  } = {}) =>
    apiRequest<PaginatedResponse<DocumentItem>>(`/api/v1/documents${buildQuery(params)}`),
  get: (id: string) => apiRequest<DocumentItem>(`/api/v1/documents/${id}`),
  upload: (formData: FormData) =>
    apiRequest<DocumentItem>("/api/v1/documents", {
      method: "POST",
      body: formData,
    }),
  update: (id: string, payload: DocumentUpdateInput) =>
    apiRequest<DocumentItem>(`/api/v1/documents/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  delete: (id: string) =>
    apiRequest<void>(`/api/v1/documents/${id}`, {
      method: "DELETE",
    }),
  getDownloadUrl: (id: string) =>
    apiRequest<SignedDownloadUrl>(`/api/v1/documents/${id}/download-url`),
  getExtraction: (id: string) =>
    apiRequest<DocumentExtraction>(`/api/v1/documents/${id}/extraction`),
  triggerExtraction: (id: string) =>
    apiRequest<{ document_id: string; extraction_status: string; job_id: string | null }>(
      `/api/v1/documents/${id}/extract`,
      { method: "POST" },
    ),
  listTrash: () =>
    apiRequest<{ items: import("@/types/core").TrashDocumentItem[]; total: number }>(
      "/api/v1/documents/trash",
    ),
  restore: (id: string) =>
    apiRequest<DocumentItem>(`/api/v1/documents/${id}/restore`, {
      method: "POST",
    }),
  permanentDelete: (id: string) =>
    apiRequest<void>(`/api/v1/documents/${id}/permanent`, {
      method: "DELETE",
    }),
  emptyTrash: () =>
    apiRequest<{ deleted_count: number }>("/api/v1/documents/trash", {
      method: "DELETE",
    }),
};

export const extractionsApi = {
  update: (id: string, extractedJson: ExtractedFields) =>
    apiRequest<DocumentExtraction>(`/api/v1/extractions/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ extracted_json: extractedJson }),
    }),
  confirm: (id: string, payload: ExtractionConfirmInput) =>
    apiRequest<ExtractionConfirmResponse>(`/api/v1/extractions/${id}/confirm`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  reject: (id: string) =>
    apiRequest<DocumentExtraction>(`/api/v1/extractions/${id}/reject`, {
      method: "POST",
    }),
};

export function resolveSignedUrl(signed: SignedDownloadUrl): string {
  if (signed.url.startsWith("http://") || signed.url.startsWith("https://")) {
    return signed.url;
  }
  return `${env.apiUrl}${signed.url}`;
}

export const eventsApi = {
  list: (params: { event_type?: string; q?: string; timeframe?: string } = {}) =>
    apiRequest<PaginatedResponse<CalendarEvent>>(`/api/v1/events${buildQuery(params)}`),
  get: (id: string) => apiRequest<CalendarEvent>(`/api/v1/events/${id}`),
  create: (payload: EventCreateInput) =>
    apiRequest<CalendarEvent>("/api/v1/events", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  update: (id: string, payload: EventUpdateInput) =>
    apiRequest<CalendarEvent>(`/api/v1/events/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  delete: (id: string) =>
    apiRequest<void>(`/api/v1/events/${id}`, {
      method: "DELETE",
    }),
};

export const calendarApi = {
  feed: (params: { start: string; end: string; item_types?: string[] }) => {
    const search = new URLSearchParams({ start: params.start, end: params.end });
    if (params.item_types) {
      for (const t of params.item_types) {
        search.append("item_types", t);
      }
    }
    return apiRequest<CalendarFeedResponse>(`/api/v1/calendar/feed?${search.toString()}`);
  },
};

export const notificationsApi = {
  list: (params: { status?: string; limit?: number; offset?: number } = {}) =>
    apiRequest<PaginatedResponse<NotificationItem>>(`/api/v1/notifications${buildQuery(params)}`),
  unreadCount: () =>
    apiRequest<{ unread_count: number }>("/api/v1/notifications/unread-count"),
  markRead: (id: string) =>
    apiRequest<NotificationItem>(`/api/v1/notifications/${id}/read`, {
      method: "PATCH",
    }),
  markAllRead: () =>
    apiRequest<{ unread_count: number }>("/api/v1/notifications/read-all", {
      method: "POST",
    }),
  dismiss: (id: string) =>
    apiRequest<void>(`/api/v1/notifications/${id}`, {
      method: "DELETE",
    }),
};

export const notificationPrefsApi = {
  get: () => apiRequest<NotificationPreferences>("/api/v1/notification-preferences"),
  update: (payload: NotificationPreferencesUpdateInput) =>
    apiRequest<NotificationPreferences>("/api/v1/notification-preferences", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
};

export const pushSubscriptionsApi = {
  getVapidPublicKey: () =>
    apiRequest<VapidPublicKeyResponse>("/api/v1/push-subscriptions/vapid-public-key"),
  list: () => apiRequest<PushSubscriptionItem[]>("/api/v1/push-subscriptions"),
  register: (payload: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
    user_agent?: string;
  }) =>
    apiRequest<PushSubscriptionItem>("/api/v1/push-subscriptions", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  delete: (id: string) =>
    apiRequest<void>(`/api/v1/push-subscriptions/${id}`, {
      method: "DELETE",
    }),
};

export const settingsApi = {
  getPreferences: () =>
    apiRequest<UserProfile["preferences"]>("/api/v1/settings/preferences"),
  updatePreferences: (payload: SettingsPreferencesUpdateInput) =>
    apiRequest<UserProfile["preferences"]>("/api/v1/settings/preferences", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  exportData: (format: "json" | "zip" = "zip") =>
    apiRequest<DataExportResponse>("/api/v1/settings/export", {
      method: "POST",
      body: JSON.stringify({ format }),
    }),
  downloadExportBlob: async (downloadPath: string): Promise<Blob> => {
    const token = getAccessToken();
    const headers = new Headers();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const fullUrl = downloadPath.startsWith("http")
      ? downloadPath
      : `${env.apiUrl}${downloadPath}`;
    let resp: Response;
    try {
      resp = await fetch(fullUrl, { headers, credentials: "include" });
    } catch {
      throw new ApiClientError(
        "Unable to reach the LifeOS API server. Please ensure the backend is running and try again.",
        0,
        "NETWORK_ERROR",
      );
    }
    if (!resp.ok) {
      throw new ApiClientError("Failed to download export archive", resp.status);
    }
    return resp.blob();
  },
  deleteAccount: (confirmation: string, currentPassword?: string) =>
    apiRequest<void>("/api/v1/settings/account", {
      method: "DELETE",
      body: JSON.stringify({
        confirmation,
        current_password: currentPassword || undefined,
      }),
    }),
};
