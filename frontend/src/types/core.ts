export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type TaskStatus = "pending" | "in_progress" | "completed" | "cancelled";

export interface Task {
  id: string;
  user_id: string;
  bill_id: string | null;
  document_id: string | null;
  title: string;
  description: string | null;
  category: string;
  priority: TaskPriority;
  status: TaskStatus;
  due_at: string | null;
  has_due_time: boolean;
  is_overdue: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskCreateInput {
  title: string;
  description?: string | null;
  category?: string;
  priority?: TaskPriority;
  status?: TaskStatus;
  due_date?: string | null;
  due_time?: string | null;
  bill_id?: string | null;
}

export interface TaskUpdateInput {
  title?: string;
  description?: string | null;
  category?: string;
  priority?: TaskPriority;
  status?: TaskStatus;
  due_date?: string | null;
  due_time?: string | null;
  clear_due_date?: boolean;
}

export type ReminderEntityType = "task" | "bill" | "document" | "event" | "custom";
export type ReminderChannel = "in_app" | "email" | "push" | "all";
export type ReminderStatus =
  | "scheduled"
  | "sent"
  | "snoozed"
  | "dismissed"
  | "completed"
  | "failed";
export type ReminderRecurrence = "none" | "daily" | "weekly" | "monthly" | "yearly";

export interface Reminder {
  id: string;
  user_id: string;
  entity_type: ReminderEntityType;
  entity_id: string | null;
  title: string;
  notes: string | null;
  remind_at: string;
  effective_at: string;
  recurrence_rule: ReminderRecurrence;
  channel: ReminderChannel;
  status: ReminderStatus;
  is_overdue: boolean;
  snoozed_until: string | null;
  completed_at: string | null;
  sent_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReminderCreateInput {
  entity_type?: ReminderEntityType;
  entity_id?: string | null;
  title: string;
  notes?: string | null;
  remind_date?: string;
  remind_time?: string;
  remind_at?: string;
  recurrence_rule?: ReminderRecurrence;
  channel?: ReminderChannel;
}

export interface ReminderUpdateInput {
  entity_type?: ReminderEntityType;
  entity_id?: string | null;
  title?: string;
  notes?: string | null;
  remind_date?: string;
  remind_time?: string;
  recurrence_rule?: ReminderRecurrence;
}

export type BillingCycle = "one_time" | "weekly" | "monthly" | "quarterly" | "yearly";
export type BillStatus =
  | "upcoming"
  | "due_soon"
  | "overdue"
  | "paid"
  | "paused"
  | "cancelled";

export interface Bill {
  id: string;
  user_id: string;
  document_id: string | null;
  title: string;
  vendor_name: string | null;
  category: string;
  amount: string;
  currency_code: string;
  billing_cycle: BillingCycle;
  due_date: string;
  next_due_date: string | null;
  effective_due_date: string | null;
  auto_pay: boolean;
  status: BillStatus;
  effective_status: BillStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface BillCreateInput {
  title: string;
  vendor_name?: string | null;
  category?: string;
  amount: string;
  currency_code?: string;
  billing_cycle: BillingCycle;
  due_date: string;
  auto_pay?: boolean;
  notes?: string | null;
}

export interface BillUpdateInput {
  title?: string;
  vendor_name?: string | null;
  category?: string;
  amount?: string;
  currency_code?: string;
  billing_cycle?: BillingCycle;
  due_date?: string;
  auto_pay?: boolean;
  status?: "upcoming" | "paused" | "cancelled";
  notes?: string | null;
}

export interface BillPayment {
  id: string;
  bill_id: string;
  user_id: string;
  document_id: string | null;
  amount: string;
  currency_code: string;
  paid_at: string;
  payment_method: string | null;
  reference_note: string | null;
  created_at: string;
}

export interface BillPaymentCreateInput {
  amount?: string;
  currency_code?: string;
  paid_at?: string;
  payment_method?: string | null;
  reference_note?: string | null;
}

export interface BillWithPaymentResponse {
  bill: Bill;
  payment: BillPayment;
}

export interface BillsSummary {
  upcoming_totals_by_currency: Record<string, string>;
  overdue_totals_by_currency: Record<string, string>;
  upcoming_count: number;
  overdue_count: number;
}

export interface DashboardSummary {
  timezone: string;
  currency_code: string;
  attention_today: {
    overdue_bills: Bill[];
    due_today_bills: Bill[];
    overdue_tasks: Task[];
    due_today_tasks: Task[];
    overdue_reminders: Reminder[];
  };
  due_soon: {
    days_ahead: number;
    bills: Bill[];
    totals_by_currency: Record<string, string>;
    overdue_totals_by_currency: Record<string, string>;
  };
  upcoming_responsibilities: {
    upcoming_reminders: Reminder[];
    upcoming_tasks: Task[];
    pending_extractions_count: number;
  };
  recent_activity: {
    recent_tasks: Task[];
    recent_bills: Bill[];
    recent_payments: BillPayment[];
  };
}

export type DocumentCategory =
  | "bill"
  | "receipt"
  | "warranty"
  | "insurance"
  | "id_reference"
  | "vehicle"
  | "education"
  | "medical"
  | "other";

export type ExtractionStatus =
  | "not_requested"
  | "queued"
  | "processing"
  | "pending_review"
  | "confirmed"
  | "rejected"
  | "failed";

export interface DocumentExtractionSummary {
  id: string;
  status: "pending_review" | "confirmed" | "rejected" | "failed";
  overall_confidence: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface TrashDocumentItem {
  id: string;
  title: string;
  document_type: DocumentCategory;
  file_name: string;
  deleted_at: string | null;
  days_remaining: number;
}

export interface DocumentItem {
  id: string;
  user_id: string;
  title: string;
  original_filename: string;
  mime_type: string;
  file_size_bytes: number;
  sha256_hash: string;
  document_type: DocumentCategory;
  extraction_status: ExtractionStatus;
  document_date: string | null;
  expiry_date: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  latest_extraction: DocumentExtractionSummary | null;
}

export interface DocumentUpdateInput {
  title?: string;
  document_type?: DocumentCategory;
  document_date?: string | null;
  expiry_date?: string | null;
  notes?: string | null;
}

export interface SignedDownloadUrl {
  url: string;
  expires_in: number;
  storage_backend: "local" | "local_dev" | "s3";
}

export interface ExtractedFields {
  document_type?: DocumentCategory;
  title?: string | null;
  vendor_name?: string | null;
  bill_number?: string | null;
  policy_number?: string | null;
  policy_type?: string | null;
  product_name?: string | null;
  brand?: string | null;
  amount?: string | null;
  currency_code?: string | null;
  billing_period?: string | null;
  billing_cycle?: BillingCycle | null;
  document_date?: string | null;
  due_date?: string | null;
  start_date?: string | null;
  expiry_date?: string | null;
  renewal_date?: string | null;
  warranty_duration?: string | null;
  payment_reference?: string | null;
  suggested_category?: string | null;
  items?: string[];
  summary?: string | null;
  suggested_action?: "bill" | "task" | "reminder" | "none";
}

export interface DocumentExtraction {
  id: string;
  document_id: string;
  user_id: string;
  provider: string;
  model_name: string;
  extracted_json: ExtractedFields;
  confidence_scores: Record<string, number>;
  overall_confidence: string | null;
  status: "pending_review" | "confirmed" | "rejected" | "failed";
  error_message: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExtractionConfirmInput {
  extracted_json?: ExtractedFields;
  create_bill?: BillCreateInput | null;
  create_task?: TaskCreateInput | null;
  create_reminder?: ReminderCreateInput | null;
  update_document?: {
    title?: string;
    document_type?: DocumentCategory;
    document_date?: string | null;
    expiry_date?: string | null;
  } | null;
}

export interface ExtractionConfirmResponse {
  extraction_id: string;
  document_id: string;
  status: string;
  created_bill_id: string | null;
  created_task_id: string | null;
  created_reminder_id: string | null;
}

export type EventCategory =
  | "personal"
  | "work"
  | "education"
  | "family"
  | "health"
  | "travel"
  | "appointment"
  | "renewal"
  | "warranty_expiry"
  | "other";

export type CalendarFeedItemType = "event" | "task" | "bill" | "reminder" | "document";

export interface CalendarEvent {
  id: string;
  user_id: string;
  document_id: string | null;
  title: string;
  description: string | null;
  event_type: EventCategory;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  location: string | null;
  reminder_minutes_before: number | null;
  created_at: string;
  updated_at: string;
}

export interface EventCreateInput {
  title: string;
  description?: string | null;
  event_type?: EventCategory;
  starts_at: string;
  ends_at?: string | null;
  all_day?: boolean;
  location?: string | null;
  reminder_minutes_before?: number | null;
}

export interface EventUpdateInput {
  title?: string;
  description?: string | null;
  event_type?: EventCategory;
  starts_at?: string;
  ends_at?: string | null;
  all_day?: boolean;
  location?: string | null;
  reminder_minutes_before?: number | null;
}

export interface CalendarFeedItem {
  id: string;
  item_type: CalendarFeedItemType;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  status: string;
  resource_id: string;
  action_url: string;
}

export interface CalendarFeedResponse {
  timezone: string;
  start: string;
  end: string;
  items: CalendarFeedItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  reminder_id: string | null;
  title: string;
  body: string;
  notification_type: string;
  resource_type: string;
  resource_id: string | null;
  action_url: string | null;
  status: "unread" | "read" | "dismissed";
  in_app_status: string;
  email_status: string;
  push_status: string;
  read_at: string | null;
  created_at: string;
}

export interface NotificationPreferences {
  timezone: string;
  in_app_notifications_enabled: boolean;
  email_notifications_enabled: boolean;
  push_notifications_enabled: boolean;
  reminder_lead_days: number;
  bill_lead_days: number;
  event_lead_minutes: number;
  task_lead_hours: number;
  quiet_hours_enabled: boolean;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
}

export interface NotificationPreferencesUpdateInput {
  timezone?: string;
  in_app_notifications_enabled?: boolean;
  email_notifications_enabled?: boolean;
  push_notifications_enabled?: boolean;
  reminder_lead_days?: number;
  bill_lead_days?: number;
  event_lead_minutes?: number;
  task_lead_hours?: number;
  quiet_hours_enabled?: boolean;
  quiet_hours_start?: string | null;
  quiet_hours_end?: string | null;
}

export interface PushSubscriptionItem {
  id: string;
  user_id: string;
  endpoint: string;
  user_agent: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface VapidPublicKeyResponse {
  configured: boolean;
  public_key: string | null;
}

export interface DataExportResponse {
  export_id: string;
  format: "json" | "zip";
  download_url: string;
  expires_in: number;
  record_counts: Record<string, number>;
}

export interface SettingsPreferencesUpdateInput {
  currency_code?: string;
  locale?: string;
  date_format?: "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD";
  ai_auto_extract_enabled?: boolean;
  timezone?: string;
  in_app_notifications_enabled?: boolean;
  email_notifications_enabled?: boolean;
  push_notifications_enabled?: boolean;
  reminder_lead_days?: number;
  bill_lead_days?: number;
  event_lead_minutes?: number;
  task_lead_hours?: number;
  quiet_hours_enabled?: boolean;
  quiet_hours_start?: string | null;
  quiet_hours_end?: string | null;
}
