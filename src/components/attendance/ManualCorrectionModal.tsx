"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import type { DtrRow } from "@/lib/attendance-engine";

interface ManualCorrectionModalProps {
  open: boolean;
  onClose: () => void;
  row: DtrRow | null;
  timezone: string;
  onSaved: () => Promise<void>;
}

function isoToLocalHHmm(iso: string | null, timeZone: string): string {
  if (!iso) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const h = parts.find((p) => p.type === "hour")?.value ?? "09";
  const m = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${h === "24" ? "00" : h}:${m}`;
}

export function ManualCorrectionModal({
  open,
  onClose,
  row,
  timezone,
  onSaved,
}: ManualCorrectionModalProps) {
  const { toast } = useToast();
  const [clockInTime, setClockInTime] = useState("09:00");
  const [clockOutTime, setClockOutTime] = useState("18:00");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !row) return;
    setClockInTime(
      row.clockInAt ? isoToLocalHHmm(row.clockInAt, timezone) : row.shiftStart || "09:00"
    );
    setClockOutTime(
      row.clockOutAt ? isoToLocalHHmm(row.clockOutAt, timezone) : row.shiftEnd || "18:00"
    );
    setReason("");
  }, [open, row, timezone]);

  if (!row) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!row) return;
    setBusy(true);
    try {
      const res = row.recordId
        ? await fetch(`/api/attendance/${row.recordId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              clockInTime,
              clockOutTime: clockOutTime || null,
              adjustmentReason: reason,
            }),
          })
        : await fetch("/api/attendance", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId: row.userId,
              workDate: row.workDate,
              clockInTime,
              clockOutTime: clockOutTime || null,
              adjustmentReason: reason,
            }),
          });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save attendance correction");
      toast("Attendance log saved & recalculated");
      await onSaved();
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Correction failed", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={row.recordId ? "Correct Attendance Log" : "Add Manual Attendance Log"}
      description={`${row.employeeName} (${row.workDate}) • Late & undertime flags recalculate automatically.`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 flex justify-between">
          <span>Plotted Shift:</span>
          <span className="font-semibold text-slate-900 tabular-nums">
            {row.shiftStart ?? "—"} – {row.shiftEnd ?? "—"}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Clock In ({timezone})
            </label>
            <input
              type="time"
              required
              value={clockInTime}
              onChange={(e) => setClockInTime(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Clock Out (optional)
            </label>
            <input
              type="time"
              value={clockOutTime}
              onChange={(e) => setClockOutTime(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Audit Reason <span className="text-rose-500">*</span>
          </label>
          <textarea
            rows={2}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g., Forgot to clock out; confirmed with building badge access"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Save & Recalculate
          </Button>
        </div>
      </form>
    </Modal>
  );
}
