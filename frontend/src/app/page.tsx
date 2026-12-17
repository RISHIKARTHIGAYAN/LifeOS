import Link from "next/link";
import {
  ArrowRight,
  CalendarCheck2,
  CheckSquare,
  FileText,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from "lucide-react";

import { DashboardPreview } from "@/components/landing/DashboardPreview";

const highlights = [
  {
    icon: FileText,
    title: "Private Document Vault",
    description:
      "Store bills, receipts, warranties, and insurance policies in isolated private storage with signed, time-limited access.",
  },
  {
    icon: Sparkles,
    title: "Human-in-the-Loop AI",
    description:
      "Extract dates, vendors, and amounts automatically, then review and confirm every detail before anything is saved.",
  },
  {
    icon: CalendarCheck2,
    title: "Calm Daily Clarity",
    description:
      "See what requires attention today, upcoming bills, calendar events, and reminders together in one unified workspace.",
  },
  {
    icon: ShieldCheck,
    title: "Privacy-First Architecture",
    description:
      "User-level data isolation, secure session management, full data export, and permanent account deletion on your terms.",
  },
] as const;

const workflowSteps = [
  {
    step: "01",
    icon: UploadCloud,
    title: "Upload a document",
    description:
      "Add a PDF or image of a utility bill, subscription invoice, warranty, or policy to your private vault.",
  },
  {
    step: "02",
    icon: Sparkles,
    title: "AI extracts relevant details",
    description:
      "LifeOS reads key dates, vendor names, and amounts in the background without interrupting your workspace.",
  },
  {
    step: "03",
    icon: CheckSquare,
    title: "Review and confirm",
    description:
      "Inspect and edit every extracted field. User confirmation is always required before any record is created.",
  },
  {
    step: "04",
    icon: CalendarCheck2,
    title: "Organised into records & reminders",
    description:
      "Confirmed details become structured bills, tasks, or reminders with timely due-date notifications.",
  },
] as const;

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-sm font-semibold text-white"
            >
              L
            </span>
            <span className="text-lg font-semibold tracking-tight">LifeOS</span>
          </Link>
          <nav aria-label="Primary navigation" className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/login"
              className="rounded-lg px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 sm:px-4"
            >
              Sign in
            </Link>
            <Link
              href="/login?mode=signup"
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 sm:px-4"
            >
              Get started
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        {/* Hero */}
        <section className="mx-auto max-w-3xl text-center">
          <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-1 text-xs font-medium text-slate-600 shadow-xs">
            Personal Operations Platform
          </p>
          <h1 className="mt-6 text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">
            Your life. Organised. Automatically.
          </h1>
          <p className="mt-5 text-base leading-relaxed text-slate-600 sm:text-lg">
            Keep every important responsibility in one place. LifeOS helps you organise bills,
            subscriptions, documents, appointments and reminders, while AI turns scattered
            information into actionable plans—with you always in control.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3 sm:gap-4">
            <Link
              href="/login?mode=signup"
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-6 py-3 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              Create free account
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-6 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              Open workspace
            </Link>
          </div>
        </section>

        {/* Product Preview */}
        <DashboardPreview />

        {/* Core Capabilities */}
        <section aria-labelledby="features-heading" className="mt-20 sm:mt-24">
          <div className="mx-auto max-w-2xl text-center">
            <h2
              id="features-heading"
              className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl"
            >
              Designed for calm, trustworthy personal operations
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
              Every module is built to reduce mental clutter while keeping your personal
              records private and under your direct control.
            </p>
          </div>

          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {highlights.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.title}
                  className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-slate-900">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {item.description}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        {/* How LifeOS works */}
        <section
          aria-labelledby="how-it-works-heading"
          className="mt-20 rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs sm:mt-24 sm:p-10"
        >
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Workflow
            </p>
            <h2
              id="how-it-works-heading"
              className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl"
            >
              How LifeOS works
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
              AI assists with reading your documents, but you always review and confirm before
              any bill, task, or reminder is created.
            </p>
          </div>

          <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {workflowSteps.map((step) => {
              const Icon = step.icon;
              return (
                <li
                  key={step.step}
                  className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-5"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-slate-800 shadow-xs">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <span className="text-xs font-semibold text-slate-400">
                      Step {step.step}
                    </span>
                  </div>
                  <h3 className="mt-4 text-sm font-semibold text-slate-900">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {step.description}
                  </p>
                </li>
              );
            })}
          </ol>
        </section>

        {/* Final CTA */}
        <section
          aria-labelledby="cta-heading"
          className="mt-20 rounded-3xl bg-slate-900 px-6 py-12 text-center text-white shadow-sm sm:mt-24 sm:px-12 sm:py-16"
        >
          <h2 id="cta-heading" className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Bring all your daily responsibilities into one calm workspace
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
            Start organising your bills, documents, events, and reminders with full privacy
            and control over your data.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/login?mode=signup"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-semibold text-slate-900 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Create free account
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 px-6 py-3 text-sm font-medium text-slate-200 transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Sign in
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-slate-500 sm:px-6">
          <p>LifeOS — Personal Operations Platform</p>
          <div className="flex items-center gap-4">
            <Link href="/login" className="hover:text-slate-800">
              Sign in
            </Link>
            <Link href="/login?mode=signup" className="hover:text-slate-800">
              Create account
            </Link>
            <Link href="/offline" className="hover:text-slate-800">
              Offline status
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
