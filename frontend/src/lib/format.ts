import type { UserPreferences } from "@/types/auth";

export function formatMoney(
  amountStr: string,
  currencyCode = "INR",
  locale = "en-IN",
): string {
  const num = Number(amountStr);
  if (Number.isNaN(num)) {
    return `${currencyCode} ${amountStr}`;
  }
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currencyCode,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${currencyCode} ${amountStr}`;
  }
}

export function formatCurrencyTotals(
  totals: Record<string, string>,
  fallbackCurrency = "INR",
  locale = "en-IN",
): string {
  const entries = Object.entries(totals);
  if (entries.length === 0) {
    return formatMoney("0.00", fallbackCurrency, locale);
  }
  return entries
    .map(([currency, amount]) => formatMoney(amount, currency, locale))
    .join(" + ");
}

export function formatDateOnly(
  isoDate: string | null | undefined,
  prefs?: Pick<UserPreferences, "date_format">,
): string {
  if (!isoDate) return "—";
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const [year, month, day] = parts;
  const fmt = prefs?.date_format ?? "DD/MM/YYYY";
  if (fmt === "MM/DD/YYYY") return `${month}/${day}/${year}`;
  if (fmt === "YYYY-MM-DD") return `${year}-${month}-${day}`;
  return `${day}/${month}/${year}`;
}

export function formatDateTimeInTz(
  isoTimestamp: string | null | undefined,
  prefs?: Pick<UserPreferences, "timezone" | "locale">,
  includeTime = true,
): string {
  if (!isoTimestamp) return "—";
  const dateObj = new Date(isoTimestamp);
  if (Number.isNaN(dateObj.getTime())) return isoTimestamp;

  const timezone = prefs?.timezone ?? "Asia/Kolkata";
  const locale = prefs?.locale ?? "en-IN";
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: timezone,
      day: "2-digit",
      month: "short",
      year: "numeric",
      ...(includeTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    }).format(dateObj);
  } catch {
    return dateObj.toISOString();
  }
}

export function toLocalDateInputValue(
  isoTimestamp: string,
  timezone = "Asia/Kolkata",
): string {
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return "";
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    return `${get("year")}-${get("month")}-${get("day")}`;
  } catch {
    return isoTimestamp.slice(0, 10);
  }
}

export function toLocalTimeInputValue(
  isoTimestamp: string,
  timezone = "Asia/Kolkata",
): string {
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return "";
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
    return `${get("hour")}:${get("minute")}`;
  } catch {
    return isoTimestamp.slice(11, 16);
  }
}
