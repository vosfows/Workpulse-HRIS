"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/ToastProvider";
import { authFetch } from "@/lib/client-utils";
import type { AttendanceRequestType, DisputeCategory } from "@/lib/constants";
import type { ShiftTemplateDto } from "@/components/schedules/PlotShiftModal";

const REQUEST_META: Record<
  AttendanceRequestType,
  { title: string; subtitle: string; startLabel: string; endLabel: string }
> = {
  CHANGE_ATTENDANCE: {
    title: "File Change Attendance Request",
    subtitle: "Request a corrected Clock In and Clock Out time for a plotted workday.",
    startLabel: "Corrected Clock In",
    endLabel: "Corrected Clock Out",
  },
  CHANGE_SHIFT: {
    title: "File Change Shift Request",
    subtitle: "Request a different shift schedule on an upcoming plotted workday.",
    startLabel: "Requested Shift Start",
    endLabel: "Requested Shift End",
  },
  OVERTIME: {
    title: "File Overtime Request",
    subtitle: "Submit overtime hours (0.5h – 12h) for HR approval and payroll credit (1.25x).",
    startLabel: "OT Start Time",
    endLabel: "OT End Time",
  },
  RESTDAY_WORK: {
    title: "File Restday Work Request",
    subtitle: "Request to work on a scheduled Rest Day (+30% premium pay on approval).",
    startLabel: "Shift Start",
    endLabel: "Shift End",
  },
  DISPUTE: {
    title: "File Attendance / Pay Dispute",
    subtitle: "Flag a missing punch, tardiness/undertime discrepancy, or pay issue for HR review.",
    startLabel: "",
    endLabel: "",
  },
};

const DISPUTE_OPTIONS: Array<{ value: DisputeCategory; label: string }> = [
  { value: "MISSING_PUNCH", label: "Missing Clock-In / Clock-Out Punch" },
  { value: "LATE_UNDERTIME", label: "Late / Undertime Computation" },
  { value: "HOLIDAY_PAY", label: "PH Holiday Pay Premium (2x / +30%)" },
  { value: "OVERTIME_PAY", label: "Overtime Pay Credit" },
  { value: "PAYSLIP_DEDUCTION", label: "Payslip Deduction Discrepancy" },
  { value: "OTHER", label: "Other Attendance / Payroll Issue" },
];

function previewHours(start: string, end: string): string | null {
  if (!start || !end || start === end) return null;
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  let diff = eh * 60 + em - (sh * 60 + sm);
  if (diff <= 0) diff += 24 * 60;
  return `${(diff / 60).toFixed(2).replace(/\.00$/, "")} hr${diff === 60 ? "" : "s"}`;
}

export function AttendanceRequestModal({
  open,
  onClose,
  type,
  todayWorkDate,
  templates,
  onFiled,
}: {
  open: boolean;
  onClose: () => void;
  type: AttendanceRequestType;
  todayWorkDate: string;
  templates: ShiftTemplateDto[];
  onFiled: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [targetDate, setTargetDate] = useState(todayWorkDate);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("18:00");
  const [disputeCategory, setDisputeCategory] =
    useState<DisputeCategory>("MISSING_PUNCH");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTargetDate(todayWorkDate);
    if (type === "OVERTIME") {
      setStartTime("18:00");
      setEndTime("20:00");
    } else {
      setStartTime("09:00");
      setEndTime("18:00");
    }
    setDisputeCategory("MISSING_PUNCH");
    setReason("");
  }, [open, type, todayWorkDate]);

  const meta = REQUEST_META[type];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await authFetch("/api/attendance-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          targetDate,
          ...(type === "DISPUTE"
            ? { disputeCategory }
            : { requestedStartTime: startTime, requestedEndTime: endTime }),
          reason,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to submit request");
      toast("Request submitted for approval");
      await onFiled();
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Submit failed", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={meta.title} description={meta.subtitle}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Target Date <span className="text-rose-500">*</span>
          </label>
          <input
            type="date"
            required
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
          />
        </div>

        {type === "DISPUTE" ? (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Dispute Category <span className="text-rose-500">*</span>
            </label>
            <Select
              value={disputeCategory}
              onChange={(v) => setDisputeCategory(v as DisputeCategory)}
              className="w-full"
              options={DISPUTE_OPTIONS}
            />
          </div>
        ) : (
          <>
            {(type === "CHANGE_SHIFT" || type === "RESTDAY_WORK") &&
              templates.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-slate-600 mb-1.5">
                    Shift Preset (optional)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {templates.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setStartTime(t.startTime);
                          setEndTime(t.endTime);
                        }}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {t.name} ({t.startTime}–{t.endTime})
                      </button>
                    ))}
                  </div>
                </div>
              )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {meta.startLabel}
                </label>
                <input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {meta.endLabel}
                </label>
                <input
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>

            {type === "OVERTIME" && previewHours(startTime, endTime) && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2 text-xs text-indigo-900">
                Computed Overtime Duration:{" "}
                <strong className="tabular-nums">{previewHours(startTime, endTime)}</strong>
              </div>
            )}
          </>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Reason / Details <span className="text-rose-500">*</span>
          </label>
          <textarea
            rows={3}
            required
            minLength={3}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Explain your request clearly for HR review..."
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Submit Request
          </Button>
        </div>
      </form>
    </Modal>
  );
}
