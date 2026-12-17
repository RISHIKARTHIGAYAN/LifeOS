import type { DocumentCategory } from "@/types/core";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const ALLOWED_UPLOAD_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  bill: "Bills",
  insurance: "Insurance",
  id_reference: "Identity & Personal",
  receipt: "Receipts",
  warranty: "Warranties",
  vehicle: "Vehicle",
  education: "Education",
  medical: "Medical",
  other: "Other",
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getMimeShortLabel(mimeType: string): string {
  switch (mimeType) {
    case "application/pdf":
      return "PDF";
    case "image/jpeg":
      return "JPEG";
    case "image/png":
      return "PNG";
    case "image/webp":
      return "WebP";
    default:
      return mimeType.split("/")[1]?.toUpperCase() || "FILE";
  }
}

export function addDaysToDateKey(yyyyMmDd: string, days: number): string {
  const parts = yyyyMmDd.split("-").map(Number);
  const [year, month, day] = parts;
  if (
    parts.length !== 3 ||
    year === undefined ||
    month === undefined ||
    day === undefined ||
    Number.isNaN(year) ||
    Number.isNaN(month) ||
    Number.isNaN(day)
  ) {
    return "";
  }
  const dt = new Date(Date.UTC(year, month - 1, day + days));
  return dt.toISOString().slice(0, 10);
}
