"use client";

import React from "react";
import { Printer } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";

export type PayslipItemDto = {
  id: string;
  userId: string;
  employeeCode: string;
  employeeName: string;
  jobTitle: string;
  departmentName: string;
  periodStart: string;
  periodEnd: string;
  payDate: string;
  status: "DRAFT" | "PUBLISHED";
  monthlySalarySnapshot: number;
  basicPay: number;
  overtimePay: number;
  holidayPay: number;
  restdayPay: number;
  allowances: number;
  grossPay: number;
  daysWorked: number;
  lateMinutes: number;
  undertimeMinutes: number;
  overtimeHours: number;
  regularHolidayDays: number;
  specialHolidayDays: number;
  restdayWorkedDays: number;
  lateDeduction: number;
  undertimeDeduction: number;
  sssDeduction: number;
  philhealthDeduction: number;
  pagibigDeduction: number;
  taxDeduction: number;
  otherDeductions: number;
  totalDeductions: number;
  netPay: number;
  notes: string | null;
  publishedAt: string | null;
  canManage: boolean;
};

function fmt(n: number, sym: string): string {
  return `${sym}${n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function PayslipViewerModal({
  open,
  onClose,
  payslip,
  company,
}: {
  open: boolean;
  onClose: () => void;
  payslip: PayslipItemDto | null;
  company: {
    companyName: string;
    brandColor: string;
    currencyCode: string;
    currencySymbol: string;
  };
}) {
  if (!payslip) return null;
  const sym = company.currencySymbol;
  const isPhp = company.currencyCode === "PHP";

  const earningRows = [
    { label: "Basic Pay", value: payslip.basicPay },
    ...(payslip.overtimePay > 0
      ? [{ label: `Overtime Pay (${payslip.overtimeHours}h · 1.25x)`, value: payslip.overtimePay }]
      : []),
    ...(payslip.holidayPay > 0
      ? [
          {
            label: `Holiday Pay Premium (${payslip.regularHolidayDays} Reg / ${payslip.specialHolidayDays} Spec)`,
            value: payslip.holidayPay,
          },
        ]
      : []),
    ...(payslip.restdayPay > 0
      ? [
          {
            label: `Restday Work Premium (${payslip.restdayWorkedDays}d · +30%)`,
            value: payslip.restdayPay,
          },
        ]
      : []),
    ...(payslip.allowances > 0
      ? [{ label: "Allowances / Bonus", value: payslip.allowances }]
      : []),
  ];

  const deductionRows = [
    ...(payslip.lateDeduction > 0
      ? [{ label: `Tardiness / Late (${payslip.lateMinutes} mins)`, value: payslip.lateDeduction }]
      : []),
    ...(payslip.undertimeDeduction > 0
      ? [
          {
            label: `Undertime (${payslip.undertimeMinutes} mins)`,
            value: payslip.undertimeDeduction,
          },
        ]
      : []),
    ...(isPhp || payslip.sssDeduction > 0
      ? [{ label: "SSS Contribution", value: payslip.sssDeduction }]
      : []),
    ...(isPhp || payslip.philhealthDeduction > 0
      ? [{ label: "PhilHealth Contribution", value: payslip.philhealthDeduction }]
      : []),
    ...(isPhp || payslip.pagibigDeduction > 0
      ? [{ label: "Pag-IBIG Contribution", value: payslip.pagibigDeduction }]
      : []),
    ...(isPhp || payslip.taxDeduction > 0
      ? [{ label: "Withholding Tax", value: payslip.taxDeduction }]
      : []),
    ...(payslip.otherDeductions > 0
      ? [{ label: "Other Deductions / Unpaid Leave", value: payslip.otherDeductions }]
      : []),
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Employee Payslip"
      description={`Pay Period: ${payslip.periodStart} to ${payslip.periodEnd}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        <div className="payslip-print-area rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <p
                className="text-lg font-bold tracking-tight"
                style={{ color: company.brandColor }}
              >
                {company.companyName}
              </p>
              <p className="text-xs text-slate-500">Official Compensation Statement</p>
            </div>
            <div className="text-right text-xs text-slate-600 tabular-nums">
              <div className="flex justify-end mb-1">
                <Badge tone={payslip.status === "PUBLISHED" ? "emerald" : "amber"}>
                  {payslip.status === "PUBLISHED" ? "Published" : "Draft Preview"}
                </Badge>
              </div>
              <p>
                Period: <strong>{payslip.periodStart}</strong> –{" "}
                <strong>{payslip.periodEnd}</strong>
              </p>
              <p>
                Pay Date: <strong>{payslip.payDate}</strong>
              </p>
            </div>
          </div>

          {/* Employee Info */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-slate-50 p-3.5 text-xs">
            <div>
              <p className="text-slate-400">Employee</p>
              <p className="font-semibold text-slate-900 mt-0.5">{payslip.employeeName}</p>
            </div>
            <div>
              <p className="text-slate-400">Code</p>
              <p className="font-semibold text-slate-900 mt-0.5 tabular-nums">
                {payslip.employeeCode}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Department</p>
              <p className="font-semibold text-slate-900 mt-0.5">{payslip.departmentName}</p>
            </div>
            <div>
              <p className="text-slate-400">Position</p>
              <p className="font-semibold text-slate-900 mt-0.5">{payslip.jobTitle}</p>
            </div>
          </div>

          {/* Attendance Summary */}
          <div className="flex flex-wrap gap-2 text-[11px] text-slate-600 tabular-nums">
            <span className="rounded-lg bg-slate-100 px-2.5 py-1">
              Days Worked: <strong>{payslip.daysWorked}</strong>
            </span>
            <span className="rounded-lg bg-slate-100 px-2.5 py-1">
              Late: <strong>{payslip.lateMinutes}m</strong>
            </span>
            <span className="rounded-lg bg-slate-100 px-2.5 py-1">
              Undertime: <strong>{payslip.undertimeMinutes}m</strong>
            </span>
            <span className="rounded-lg bg-slate-100 px-2.5 py-1">
              Approved OT: <strong>{payslip.overtimeHours}h</strong>
            </span>
          </div>

          {/* Itemized Breakdown */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500 border-b border-slate-100 pb-1.5">
                Earnings
              </p>
              {earningRows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between text-xs text-slate-700"
                >
                  <span>{row.label}</span>
                  <span className="font-medium tabular-nums">{fmt(row.value, sym)}</span>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-xs font-bold text-slate-900">
                <span>Gross Pay</span>
                <span className="tabular-nums">{fmt(payslip.grossPay, sym)}</span>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500 border-b border-slate-100 pb-1.5">
                Deductions
              </p>
              {deductionRows.length === 0 ? (
                <p className="text-xs text-slate-400">No deductions</p>
              ) : (
                deductionRows.map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between text-xs text-slate-700"
                  >
                    <span>{row.label}</span>
                    <span className="font-medium tabular-nums text-rose-700">
                      -{fmt(row.value, sym)}
                    </span>
                  </div>
                ))
              )}
              <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-xs font-bold text-slate-900">
                <span>Total Deductions</span>
                <span className="tabular-nums text-rose-700">
                  -{fmt(payslip.totalDeductions, sym)}
                </span>
              </div>
            </div>
          </div>

          {/* Net Pay Box */}
          <div className="flex items-center justify-between rounded-xl bg-slate-900 px-5 py-4 text-white">
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-300">Net Pay</p>
              <p className="text-[11px] text-slate-400">Take-home compensation</p>
            </div>
            <p className="text-2xl font-bold tabular-nums">{fmt(payslip.netPay, sym)}</p>
          </div>

          {payslip.notes && (
            <p className="text-xs text-slate-500 border-t border-slate-100 pt-3">
              <strong>Notes:</strong> {payslip.notes}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 no-print">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Print / Save PDF
          </Button>
        </div>
      </div>
    </Modal>
  );
}
