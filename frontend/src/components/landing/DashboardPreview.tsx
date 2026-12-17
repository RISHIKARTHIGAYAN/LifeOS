import {
  AlarmClock,
  CalendarClock,
  CheckCircle2,
  FileText,
  Receipt,
  Sparkles,
} from "lucide-react";

const SAMPLE_ITEMS = [
  {
    icon: Receipt,
    category: "Bill",
    title: "BESCOM Electricity Bill",
    detail: "₹1,850.00 · Due in 3 days",
    badge: "Due soon",
    badgeClass: "bg-amber-100 text-amber-800",
  },
  {
    icon: AlarmClock,
    category: "Reminder",
    title: "Renew Car Insurance Policy",
    detail: "Tomorrow, 10:00 AM · Annual reminder",
    badge: "Scheduled",
    badgeClass: "bg-sky-100 text-sky-800",
  },
  {
    icon: FileText,
    category: "Document Vault",
    title: "Fiber_Broadband_Dec.pdf",
    detail: "AI extracted ₹999.00 · Awaiting your review",
    badge: "Pending review",
    badgeClass: "bg-slate-100 text-slate-700",
  },
  {
    icon: CalendarClock,
    category: "Event",
    title: "Annual Health Checkup",
    detail: "Friday, 9:30 AM · City Clinic",
    badge: "Confirmed",
    badgeClass: "bg-emerald-100 text-emerald-800",
  },
] as const;

export function DashboardPreview() {
  return (
    <section
      aria-label="LifeOS product preview"
      className="mx-auto mt-14 max-w-5xl rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-xs font-semibold text-white"
          >
            L
          </span>
          <div className="text-left">
            <p className="text-sm font-semibold text-slate-900">Today&apos;s Overview</p>
            <p className="text-xs text-slate-500">Asia/Kolkata · INR</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
          Product preview (sample data)
        </span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 text-left">
          <p className="text-xs font-medium text-slate-500">Attention Today</p>
          <p className="mt-1 text-xl font-semibold text-slate-900">2 items</p>
          <p className="mt-0.5 text-xs text-slate-600">1 bill due soon · 1 reminder</p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 text-left">
          <p className="text-xs font-medium text-slate-500">Upcoming Bills (7 days)</p>
          <p className="mt-1 text-xl font-semibold text-slate-900">₹2,849.00</p>
          <p className="mt-0.5 text-xs text-slate-600">Electricity &amp; Fiber Broadband</p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 text-left">
          <p className="text-xs font-medium text-slate-500">Vault Extractions</p>
          <p className="mt-1 flex items-center gap-1.5 text-xl font-semibold text-slate-900">
            <Sparkles className="h-4 w-4 text-slate-700" aria-hidden="true" />1 to review
          </p>
          <p className="mt-0.5 text-xs text-slate-600">Confirmed only after your approval</p>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-slate-200/80 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 text-left">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Upcoming Responsibilities
          </p>
          <span className="text-xs text-slate-500">Next 7 days</span>
        </div>
        <ul className="divide-y divide-slate-100">
          {SAMPLE_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <li
                key={item.title}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-slate-900">{item.title}</p>
                    <p className="text-xs text-slate-500">
                      {item.category} · {item.detail}
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${item.badgeClass}`}
                >
                  {item.badge}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
