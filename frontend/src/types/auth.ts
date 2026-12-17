export interface UserPreferences {
  currency_code: string;
  locale: string;
  timezone: string;
  date_format: string;
  in_app_notifications_enabled: boolean;
  email_notifications_enabled: boolean;
  push_notifications_enabled: boolean;
  ai_auto_extract_enabled: boolean;
  reminder_lead_days: number;
  bill_lead_days: number;
  event_lead_minutes: number;
  task_lead_hours: number;
  quiet_hours_enabled: boolean;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  role: string;
  email_verified?: boolean;
  created_at: string;
  preferences: UserPreferences;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: UserProfile;
}

export interface RegisterResponse {
  message: string;
  email_verification_required: boolean;
  user: UserProfile;
}

export interface MessageResponse {
  message: string;
}

export interface ApiErrorDetail {
  field: string;
  issue: string;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details: ApiErrorDetail[];
    request_id: string | null;
  };
}
