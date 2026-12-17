"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Plus, Search, X } from "lucide-react";

import { BillCard } from "@/components/bills/BillCard";
import {
  BillModal,
  type BillFieldErrors,
  type BillFormState,
} from "@/components/bills/BillModal";
import { BillSummaryCards } from "@/components/bills/BillSummaryCards";
import { RecordPaymentModal } from "@/components/bills/RecordPaymentModal";
import { useUserProfile } from "@/components/layout/UserProfileContext";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
} from "@/components/ui/StateBlocks";
import { billsApi } from "@/lib/api-client";
import type { Bill, BillPayment, BillsSummary } from "@/types/core";

const DECIMAL_AMOUNT_RE = /^\d+(\.\d{1,2})?$/;
const CURRENCY_CODE_RE = /^[A-Za-z]{3}$/;

export default function BillsPage() {
  const profile = useUserProfile();
  const prefs = profile?.preferences;
  const defaultCurrency = prefs?.currency_code ?? "INR";
  const locale = prefs?.locale ?? "en-IN";

  const [bills, setBills] = useState<Bill[]>([]);
  const [summaryBills, setSummaryBills] = useState<Bill[]>([]);
  const [summary, setSummary] = useState<BillsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [cycleFilter, setCycleFilter] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [form, setForm] = useState<BillFormState>({
    title: "",
    vendorName: "",
    category: "utilities",
    amount: "",
    currencyCode: defaultCurrency,
    billingCycle: "monthly",
    dueDate: "",
    autoPay: false,
    notes: "",
  });
  const [fieldErrors, setFieldErrors] = useState<BillFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [payingBill, setPayingBill] = useState<Bill | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payDate, setPayDate] = useState("");
  const [payMethod, setPayMethod] = useState("UPI");
  const [payRef, setPayRef] = useState("");
  const [payAmountError, setPayAmountError] = useState<string | undefined>(undefined);
  const [payError, setPayError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);

  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [paymentsByBill, setPaymentsByBill] = useState<Record<string, BillPayment[]>>({});
  const [historyLoadingId, setHistoryLoadingId] = useState<string | null>(null);

  const loadBillsAndSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [billsRes, summaryRes] = await Promise.all([
        billsApi.list({
          status: statusFilter || undefined,
          billing_cycle: cycleFilter || undefined,
          limit: 100,
        }),
        billsApi.summary(30),
      ]);
      setBills(billsRes.items);
      if (!statusFilter && !cycleFilter) {
        setSummaryBills(billsRes.items);
      }
      setSummary(summaryRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load bills");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, cycleFilter]);

  useEffect(() => {
    void loadBillsAndSummary();
  }, [loadBillsAndSummary]);

  function openCreateModal() {
    setEditingBill(null);
    setForm({
      title: "",
      vendorName: "",
      category: "utilities",
      amount: "",
      currencyCode: defaultCurrency,
      billingCycle: "monthly",
      dueDate: "",
      autoPay: false,
      notes: "",
    });
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(bill: Bill) {
    setEditingBill(bill);
    setForm({
      title: bill.title,
      vendorName: bill.vendor_name ?? "",
      category: bill.category,
      amount: bill.amount,
      currencyCode: bill.currency_code,
      billingCycle: bill.billing_cycle,
      dueDate: bill.effective_due_date ?? bill.due_date,
      autoPay: bill.auto_pay,
      notes: bill.notes ?? "",
    });
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
  }

  function openPayModal(bill: Bill) {
    setPayingBill(bill);
    setPayAmount(bill.amount);
    setPayDate("");
    setPayMethod("UPI");
    setPayRef("");
    setPayAmountError(undefined);
    setPayError(null);
  }

  function clearFieldError(field: keyof BillFieldErrors) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  async function handleSaveBill(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const amountStr = form.amount.trim();
    const currencyStr = form.currencyCode.trim().toUpperCase();
    const nextErrors: BillFieldErrors = {};

    if (!form.title.trim()) {
      nextErrors.title = "Bill title is required.";
    }
    if (!DECIMAL_AMOUNT_RE.test(amountStr) || Number(amountStr) <= 0) {
      nextErrors.amount = "Enter a valid positive amount with up to 2 decimal places.";
    }
    if (!CURRENCY_CODE_RE.test(currencyStr)) {
      nextErrors.currencyCode = "Use a 3-letter ISO currency code.";
    }
    if (!form.dueDate) {
      nextErrors.dueDate = "Due date is required.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError(
        nextErrors.amount ??
          (nextErrors.title || nextErrors.dueDate
            ? "Title and due date are required."
            : nextErrors.currencyCode ?? "Please fix the highlighted fields."),
      );
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        vendor_name: form.vendorName.trim() || null,
        category: form.category.trim() || "utilities",
        amount: amountStr,
        currency_code: currencyStr || defaultCurrency,
        billing_cycle: form.billingCycle,
        due_date: form.dueDate,
        auto_pay: form.autoPay,
        notes: form.notes.trim() || null,
      };
      if (editingBill) {
        const updated = await billsApi.update(editingBill.id, payload);
        setSummaryBills((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item)),
        );
      } else {
        const created = await billsApi.create(payload);
        setSummaryBills((prev) => [created, ...prev]);
      }
      setModalOpen(false);
      await loadBillsAndSummary();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save bill");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!payingBill) return;
    setPayError(null);
    setPayAmountError(undefined);

    const amountStr = payAmount.trim();
    if (!DECIMAL_AMOUNT_RE.test(amountStr) || Number(amountStr) <= 0) {
      const msg = "Enter a valid positive payment amount.";
      setPayAmountError(msg);
      setPayError(msg);
      return;
    }

    setPaying(true);
    try {
      const payload = {
        amount: amountStr,
        currency_code: payingBill.currency_code,
        payment_method: payMethod.trim() || null,
        reference_note: payRef.trim() || null,
        ...(payDate ? { paid_at: `${payDate}T12:00:00Z` } : {}),
      };
      const res = await billsApi.logPayment(payingBill.id, payload);
      setPaymentsByBill((prev) => ({
        ...prev,
        [payingBill.id]: [res.payment, ...(prev[payingBill.id] ?? [])],
      }));
      setSummaryBills((prev) =>
        prev.map((item) => (item.id === res.bill.id ? res.bill : item)),
      );
      setPayingBill(null);
      await loadBillsAndSummary();
    } catch (err) {
      setPayError(err instanceof Error ? err.message : "Failed to record payment");
    } finally {
      setPaying(false);
    }
  }

  async function handleDelete(billId: string) {
    setBusyId(billId);
    try {
      await billsApi.delete(billId);
      setSummaryBills((prev) => prev.filter((item) => item.id !== billId));
      await loadBillsAndSummary();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete bill");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleHistory(billId: string) {
    if (expandedHistoryId === billId) {
      setExpandedHistoryId(null);
      return;
    }
    setExpandedHistoryId(billId);
    if (!paymentsByBill[billId]) {
      setHistoryLoadingId(billId);
      try {
        const res = await billsApi.listPayments(billId);
        setPaymentsByBill((prev) => ({ ...prev, [billId]: res.items }));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load payment history");
      } finally {
        setHistoryLoadingId(null);
      }
    }
  }

  function clearFilters() {
    setSearch("");
    setStatusFilter("");
    setCycleFilter("");
  }

  const normalizedQuery = search.trim().toLowerCase();
  const filteredBills = bills.filter((bill) => {
    if (!normalizedQuery) return true;
    return (
      bill.title.toLowerCase().includes(normalizedQuery) ||
      (bill.vendor_name?.toLowerCase().includes(normalizedQuery) ?? false) ||
      bill.category.toLowerCase().includes(normalizedQuery) ||
      (bill.notes?.toLowerCase().includes(normalizedQuery) ?? false)
    );
  });

  const hasActiveFilters = Boolean(normalizedQuery || statusFilter || cycleFilter);
  const kpiBills = statusFilter || cycleFilter ? summaryBills : bills;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text-primary)]">
            Bills &amp; Subscriptions
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            Track upcoming payments, recurring schedules, and payment history.{" "}
            {!loading && (
              <span className="text-[var(--color-text-muted)]">
                · {bills.length} {bills.length === 1 ? "bill" : "bills"}
                {summary && summary.overdue_count > 0 ? (
                  <span className="font-medium text-[var(--color-error-text)]">
                    {" "}
                    · {summary.overdue_count} overdue
                  </span>
                ) : null}
              </span>
            )}
          </p>
        </div>
        <Button
          type="button"
          variant="primary"
          onClick={openCreateModal}
          className="w-full sm:w-auto"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Bill
        </Button>
      </header>

      {summary && (
        <BillSummaryCards
          summary={summary}
          bills={kpiBills}
          defaultCurrency={defaultCurrency}
          locale={locale}
        />
      )}

      <Card padding="sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--color-text-subtle)]"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search bills, vendors, or categories..."
              aria-label="Search bills"
              className="pl-9"
            />
          </div>

          <Select
            aria-label="Filter bills by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Statuses</option>
            <option value="overdue">Overdue</option>
            <option value="due_soon">Due Soon</option>
            <option value="upcoming">Upcoming</option>
            <option value="paid">Paid</option>
            <option value="paused">Paused</option>
          </Select>

          <Select
            aria-label="Filter bills by frequency"
            value={cycleFilter}
            onChange={(e) => setCycleFilter(e.target.value)}
          >
            <option value="">All Frequencies</option>
            <option value="one_time">One-time</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
            <option value="yearly">Yearly</option>
          </Select>
        </div>

        {hasActiveFilters && (
          <div className="mt-3 flex items-center justify-between border-t border-[var(--color-border-subtle)] pt-2.5">
            <span className="text-xs text-[var(--color-text-muted)]">
              Showing {filteredBills.length} matching{" "}
              {filteredBills.length === 1 ? "bill" : "bills"}
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-accent-primary)] hover:text-[var(--color-accent-hover)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Clear filters
            </button>
          </div>
        )}
      </Card>

      {error && (
        <ErrorBanner message={error} onRetry={() => void loadBillsAndSummary()} />
      )}

      {loading ? (
        <LoadingState label="Loading bills..." />
      ) : filteredBills.length === 0 ? (
        <EmptyState
          title={hasActiveFilters ? "No matching bills" : "No bills recorded yet"}
          description={
            hasActiveFilters
              ? "No bills match your current filters. Try clearing or adjusting them."
              : "Add utility bills, rent, or recurring subscriptions to keep track of due dates."
          }
          action={
            hasActiveFilters ? (
              <Button type="button" variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : (
              <Button type="button" variant="primary" onClick={openCreateModal}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add your first bill
              </Button>
            )
          }
        />
      ) : (
        <ul className="space-y-3">
          {filteredBills.map((bill) => (
            <BillCard
              key={bill.id}
              bill={bill}
              prefs={prefs}
              locale={locale}
              historyExpanded={expandedHistoryId === bill.id}
              historyLoading={historyLoadingId === bill.id}
              payments={paymentsByBill[bill.id] ?? []}
              busy={busyId === bill.id}
              onPay={openPayModal}
              onToggleHistory={(id) => void toggleHistory(id)}
              onEdit={openEditModal}
              onDelete={(id) => void handleDelete(id)}
            />
          ))}
        </ul>
      )}

      <BillModal
        open={modalOpen}
        editingBill={editingBill}
        form={form}
        fieldErrors={fieldErrors}
        formError={formError}
        saving={saving}
        onChange={setForm}
        onClearFieldError={clearFieldError}
        onClose={() => {
          if (!saving) setModalOpen(false);
        }}
        onSubmit={handleSaveBill}
      />

      <RecordPaymentModal
        bill={payingBill}
        prefs={prefs}
        locale={locale}
        amount={payAmount}
        paidDate={payDate}
        method={payMethod}
        referenceNote={payRef}
        amountError={payAmountError}
        formError={payError}
        paying={paying}
        onAmountChange={(value) => {
          setPayAmountError(undefined);
          setPayAmount(value);
        }}
        onPaidDateChange={setPayDate}
        onMethodChange={setPayMethod}
        onReferenceNoteChange={setPayRef}
        onClose={() => {
          if (!paying) setPayingBill(null);
        }}
        onSubmit={handleLogPayment}
      />
    </div>
  );
}
