"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Sparkles } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/ToastProvider";
import { authFetch } from "@/lib/client-utils";
import type { PayslipPreviewDto } from "@/lib/payslip-service";
import type { PayslipItemDto } from "@/components/payslips/PayslipViewerModal";

interface GeneratePayslipModalProps {
  open: boolean;
  onClose: () => void;
  employees: Array<{
    id: string;
    name: string;
    employeeCode: string;
    departmentName: string;
    canEdit: boolean;
  }>;
  currencySymbol: string;
  editing?: PayslipItemDto | null;
  onSaved: () => Promise<void>;
}

function defaultPeriod() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return {
    start: `${y}-${m}-01`,
    end: `${y}-${m}-15`,
    payDate: `${y}-${m}-15`,
  };
}

function fmtMoney(n: number, sym: string): string {
  return `${sym}${n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function GeneratePayslipModal({
  open,
  onClose,
  employees,
  currencySymbol,
  editing,
  onSaved,
}: GeneratePayslipModalProps) {
  const { toast } = useToast();
  const eligible = useMemo(() => employees.filter((e) => e.canEdit), [employees]);
  const isEditing = Boolean(editing);

  const [userId, setUserId] = useState("");
  const [periodStart, setPeriodStart] = useState(() => defaultPeriod().start);
  const [periodEnd, setPeriodEnd] = useState(() => defaultPeriod().end);
  const [payDate, setPayDate] = useState(() => defaultPeriod().payDate);

  const [preview, setPreview] = useState<PayslipPreviewDto | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Editable lines
  const [basicPay, setBasicPay] = useState("0");
  const [overtimePay, setOvertimePay] = useState("0");
  const [holidayPay, setHolidayPay] = useState("0");
  const [restdayPay, setRestdayPay] = useState("0");
  const [allowances, setAllowances] = useState("0");
  const [lateDeduction, setLateDeduction] = useState("0");
  const [undertimeDeduction, setUndertimeDeduction] = useState("0");
  const [sssDeduction, setSssDeduction] = useState("0");
  const [philhealthDeduction, setPhilhealthDeduction] = useState("0");
  const [pagibigDeduction, setPagibigDeduction] = useState("0");
  const [taxDeduction, setTaxDeduction] = useState("0");
  const [otherDeductions, setOtherDeductions] = useState("0");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setUserId(editing.userId);
      setPeriodStart(editing.periodStart);
      setPeriodEnd(editing.periodEnd);
      setPayDate(editing.payDate);
      setBasicPay(String(editing.basicPay));
      setOvertimePay(String(editing.overtimePay));
      setHolidayPay(String(editing.holidayPay));
      setRestdayPay(String(editing.restdayPay));
      setAllowances(String(editing.allowances));
      setLateDeduction(String(editing.lateDeduction));
      setUndertimeDeduction(String(editing.undertimeDeduction));
      setSssDeduction(String(editing.sssDeduction));
      setPhilhealthDeduction(String(editing.philhealthDeduction));
      setPagibigDeduction(String(editing.pagibigDeduction));
      setTaxDeduction(String(editing.taxDeduction));
      setOtherDeductions(String(editing.otherDeductions));
      setNotes(editing.notes ?? "");
      setPreview(null);
      setPreviewError(null);
      return;
    }
    setPreviewError(null);
    const def = defaultPeriod();
    setPeriodStart(def.start);
    setPeriodEnd(def.end);
    setPayDate(def.payDate);
  }, [open, editing]);

  useEffect(() => {
    if (!open || editing) return;
    if (!userId && eligible.length > 0) {
      setUserId(eligible[0].id);
    }
  }, [open, editing, eligible, userId]);

  useEffect(() => {
    if (!open || isEditing || !userId || !periodStart || !periodEnd) {
      return;
    }
    if (periodEnd < periodStart) {
      setPreview(null);
      setPreviewError("Cutoff End cannot precede Cutoff Start.");
      return;
    }
    const ctrl = new AbortController();
    setPreviewLoading(true);
    setPreviewError(null);
    authFetch("/api/payslips/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, periodStart, periodEnd }),
      signal: ctrl.signal,
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          setPreview(null);
          setPreviewError(data.error || "Unable to preview payslip for this period.");
          return;
        }
        const p: PayslipPreviewDto = data.preview;
        setPreview(p);
        setPreviewError(null);
        setBasicPay(String(p.basicPay));
        setOvertimePay(String(p.overtimePay));
        setHolidayPay(String(p.holidayPay));
        setRestdayPay(String(p.restdayPay));
        setAllowances(String(p.allowances));
        setLateDeduction(String(p.lateDeduction));
        setUndertimeDeduction(String(p.undertimeDeduction));
        setSssDeduction(String(p.sssDeduction));
        setPhilhealthDeduction(String(p.philhealthDeduction));
        setPagibigDeduction(String(p.pagibigDeduction));
        setTaxDeduction(String(p.taxDeduction));
        setOtherDeductions(String(p.otherDeductions));
        setNotes(p.suggestedNotes);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setPreview(null);
        setPreviewError("Failed to calculate payslip preview.");
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setPreviewLoading(false);
      });

    return () => ctrl.abort();
  }, [open, isEditing, userId, periodStart, periodEnd]);

  const num = (v: string) => Math.max(0, Number(v) || 0);
  const grossPay =
    num(basicPay) +
    num(overtimePay) +
    num(holidayPay) +
    num(restdayPay) +
    num(allowances);
  const totalDeductions =
    num(lateDeduction) +
    num(undertimeDeduction) +
    num(sssDeduction) +
    num(philhealthDeduction) +
    num(pagibigDeduction) +
    num(taxDeduction) +
    num(otherDeductions);
  const netPay = Math.max(0, grossPay - totalDeductions);
  const sym = preview?.currencySymbol ?? currencySymbol;

  async function submitWithStatus(status: "DRAFT" | "PUBLISHED") {
    if (!userId && !editing) return;
    setBusy(true);
    try {
      const payload = {
        payDate,
        status,
        basicPay: num(basicPay),
        overtimePay: num(overtimePay),
        holidayPay: num(holidayPay),
        restdayPay: num(restdayPay),
        allowances: num(allowances),
        lateDeduction: num(lateDeduction),
        undertimeDeduction: num(undertimeDeduction),
        sssDeduction: num(sssDeduction),
        philhealthDeduction: num(philhealthDeduction),
        pagibigDeduction: num(pagibigDeduction),
        taxDeduction: num(taxDeduction),
        otherDeductions: num(otherDeductions),
        notes: notes || null,
      };
      const res = editing
        ? await authFetch(`/api/payslips/${editing.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await authFetch("/api/payslips", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId,
              periodStart,
              periodEnd,
              ...payload,
            }),
          });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save payslip");
      toast(
        status === "PUBLISHED"
          ? "Payslip published and visible to employee"
          : editing
          ? "Draft payslip updated"
          : "Payslip saved as Draft"
      );
      await onSaved();
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save payslip", "error");
    } finally {
      setBusy(false);
    }
  }

  const snapshot = editing
    ? {
        monthlySalarySnapshot: editing.monthlySalarySnapshot,
        daysWorked: editing.daysWorked,
        lateMinutes: editing.lateMinutes,
        undertimeMinutes: editing.undertimeMinutes,
        overtimeHours: editing.overtimeHours,
        regularHolidayDays: editing.regularHolidayDays,
        specialHolidayDays: editing.specialHolidayDays,
        restdayWorkedDays: editing.restdayWorkedDays,
        warnings: [] as string[],
      }
    : preview;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? `Edit Draft Payslip — ${editing.employeeName}` : "Generate Payslip"}
      description={
        editing
          ? `Adjust earnings or deductions for ${editing.periodStart} to ${editing.periodEnd} before publishing.`
          : "Auto-pulls attendance, tardiness/undertime, approved OT, restday work, and PH holidays. All lines are editable before publishing."
      }
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Employee
            </label>
            <Select
              value={userId}
              onChange={setUserId}
              disabled={isEditing}
              placeholder="Select employee..."
              className="w-full"
              options={eligible.map((e) => ({
                value: e.id,
                label: e.name,
                description: `${e.employeeCode} • ${e.departmentName}`,
              }))}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Pay Date
            </label>
            <input
              type="date"
              value={payDate}
              onChange={(e) => setPayDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Cutoff Start
            </label>
            <input
              type="date"
              value={periodStart}
              disabled={isEditing}
              onChange={(e) => setPeriodStart(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Cutoff End
            </label>
            <input
              type="date"
              value={periodEnd}
              min={periodStart}
              disabled={isEditing}
              onChange={(e) => {
                setPeriodEnd(e.target.value);
                setPayDate(e.target.value);
              }}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500"
            />
          </div>
        </div>

        {previewLoading && (
          <p className="text-xs text-slate-400">Calculating attendance & pay breakdown...</p>
        )}

        {previewError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 flex items-start gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-rose-600" />
            <span>{previewError}</span>
          </div>
        )}

        {snapshot && (
          <>
            {/* Attendance Snapshot */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-[11px] text-slate-600 tabular-nums">
              <Sparkles className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
              <span>
                Base: <strong>{fmtMoney(snapshot.monthlySalarySnapshot, sym)}/mo</strong>
              </span>
              <span>• Worked: <strong>{snapshot.daysWorked}d</strong></span>
              <span>• Late: <strong>{snapshot.lateMinutes}m</strong></span>
              <span>• UT: <strong>{snapshot.undertimeMinutes}m</strong></span>
              <span>• OT: <strong>{snapshot.overtimeHours}h</strong></span>
              {snapshot.regularHolidayDays > 0 && (
                <span className="text-rose-700 font-semibold">
                  • Reg Holiday: {snapshot.regularHolidayDays}d (2x)
                </span>
              )}
              {snapshot.specialHolidayDays > 0 && (
                <span className="text-violet-700 font-semibold">
                  • Spec Holiday: {snapshot.specialHolidayDays}d
                </span>
              )}
              {snapshot.restdayWorkedDays > 0 && (
                <span className="text-amber-700 font-semibold">
                  • Restday: {snapshot.restdayWorkedDays}d (+30%)
                </span>
              )}
            </div>

            {snapshot.warnings.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-1">
                {snapshot.warnings.map((w, i) => (
                  <p key={i} className="flex items-start gap-2 text-xs text-amber-900">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" />
                    <span>{w}</span>
                  </p>
                ))}
              </div>
            )}

            {/* Editable Two-Column Earnings & Deductions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2.5 rounded-2xl border border-slate-200/80 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                  Earnings ({sym})
                </p>
                {[
                  { label: "Basic Pay", val: basicPay, set: setBasicPay },
                  { label: "Overtime Pay (1.25x)", val: overtimePay, set: setOvertimePay },
                  { label: "PH Holiday Premium", val: holidayPay, set: setHolidayPay },
                  { label: "Restday Work (+30%)", val: restdayPay, set: setRestdayPay },
                  { label: "Allowances / Bonus", val: allowances, set: setAllowances },
                ].map((f) => (
                  <div key={f.label} className="flex items-center justify-between gap-2">
                    <label className="text-xs text-slate-600">{f.label}</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={f.val}
                      onChange={(e) => f.set(e.target.value)}
                      className="w-28 rounded-lg border border-slate-200 px-2.5 py-1 text-right text-xs tabular-nums"
                    />
                  </div>
                ))}
                <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs font-semibold text-slate-900 tabular-nums">
                  <span>Gross Pay</span>
                  <span>{fmtMoney(grossPay, sym)}</span>
                </div>
              </div>

              <div className="space-y-2.5 rounded-2xl border border-slate-200/80 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-rose-700">
                  Deductions ({sym})
                </p>
                {[
                  { label: "Late Deduction", val: lateDeduction, set: setLateDeduction },
                  { label: "Undertime Deduction", val: undertimeDeduction, set: setUndertimeDeduction },
                  { label: "SSS", val: sssDeduction, set: setSssDeduction },
                  { label: "PhilHealth", val: philhealthDeduction, set: setPhilhealthDeduction },
                  { label: "Pag-IBIG", val: pagibigDeduction, set: setPagibigDeduction },
                  { label: "Withholding Tax", val: taxDeduction, set: setTaxDeduction },
                  { label: "Other / Unpaid Leave", val: otherDeductions, set: setOtherDeductions },
                ].map((f) => (
                  <div key={f.label} className="flex items-center justify-between gap-2">
                    <label className="text-xs text-slate-600">{f.label}</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={f.val}
                      onChange={(e) => f.set(e.target.value)}
                      className="w-28 rounded-lg border border-slate-200 px-2.5 py-1 text-right text-xs tabular-nums"
                    />
                  </div>
                ))}
                <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs font-semibold text-slate-900 tabular-nums">
                  <span>Total Deductions</span>
                  <span>{fmtMoney(totalDeductions, sym)}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-2xl bg-slate-900 px-5 py-3.5 text-white">
              <span className="text-xs font-medium text-slate-300">Estimated Net Pay</span>
              <span className="text-xl font-bold tabular-nums">
                {fmtMoney(netPay, sym)}
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payslip Notes (optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Semi-monthly payroll payout"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
              />
            </div>
          </>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="secondary"
            loading={busy}
            disabled={!snapshot}
            onClick={() => submitWithStatus("DRAFT")}
          >
            {editing ? "Save Draft Changes" : "Save as Draft"}
          </Button>
          <Button
            type="button"
            loading={busy}
            disabled={!snapshot}
            onClick={() => submitWithStatus("PUBLISHED")}
          >
            {editing ? "Save & Publish" : "Publish Immediately"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
