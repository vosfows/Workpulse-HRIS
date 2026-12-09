"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";

export type ShiftTemplateDto = {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  color: string;
};

export type ScheduleCellDto = {
  id: string;
  userId: string;
  workDate: string;
  startTime: string;
  endTime: string;
  isOvernight: boolean;
  isRestDay: boolean;
  notes: string | null;
};

interface PlotShiftModalProps {
  open: boolean;
  onClose: () => void;
  employee: { id: string; name: string } | null;
  workDate: string;
  existing: ScheduleCellDto | null;
  hasAttendance: boolean;
  templates: ShiftTemplateDto[];
  onSaved: () => Promise<void>;
}

export function PlotShiftModal({
  open,
  onClose,
  employee,
  workDate,
  existing,
  hasAttendance,
  templates,
  onSaved,
}: PlotShiftModalProps) {
  const { toast } = useToast();
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("18:00");
  const [isRestDay, setIsRestDay] = useState(false);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStartTime(existing && !existing.isRestDay ? existing.startTime : "09:00");
    setEndTime(existing && !existing.isRestDay ? existing.endTime : "18:00");
    setIsRestDay(existing?.isRestDay ?? false);
    setNotes(existing?.notes ?? "");
  }, [open, existing]);

  if (!employee) return null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!employee) return;
    setSaving(true);
    try {
      const res = await fetch("/api/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: employee.id,
          workDate,
          startTime,
          endTime,
          isRestDay,
          notes: notes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save schedule");
      toast(
        data.warningExistingAttendance
          ? "Schedule saved (existing attendance snapshot preserved)"
          : `Schedule saved for ${employee.name}`
      );
      await onSaved();
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save schedule", "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleClear() {
    if (!existing) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/schedules/${existing.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to clear shift");
      toast("Schedule cleared");
      await onSaved();
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to clear shift", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Plot Shift — ${employee.name}`}
      description={`Work date: ${workDate}`}
    >
      <form onSubmit={handleSave} className="space-y-4">
        {hasAttendance && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
            <span>
              An attendance record already exists on this date. Updating the shift will
              not overwrite the historical attendance snapshot.
            </span>
          </div>
        )}

        <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3.5 py-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={isRestDay}
            onChange={(e) => setIsRestDay(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300"
          />
          <div>
            <p className="text-sm font-medium text-slate-800">Mark as Rest Day</p>
            <p className="text-xs text-slate-500">
              Employee is scheduled off on this date
            </p>
          </div>
        </label>

        {!isRestDay && (
          <>
            <div>
              <p className="text-xs font-medium text-slate-600 mb-2">
                Quick Shift Templates
              </p>
              <div className="grid grid-cols-2 gap-2">
                {templates.map((t) => {
                  const selected = startTime === t.startTime && endTime === t.endTime;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setStartTime(t.startTime);
                        setEndTime(t.endTime);
                      }}
                      className={`rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                        selected
                          ? "border-indigo-500 bg-indigo-50/70"
                          : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <p className="text-xs font-semibold text-slate-900">{t.name}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {t.startTime} – {t.endTime}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Start Time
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
                  End Time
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
            {endTime <= startTime && (
              <p className="text-xs text-violet-700 bg-violet-50 rounded-lg px-3 py-1.5">
                Overnight shift detected — shift ends on the following calendar day.
              </p>
            )}
          </>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Notes (optional)
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g., WFH, on-site coverage..."
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
          />
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
          {existing ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              loading={saving}
              onClick={handleClear}
              className="!text-rose-600 hover:!bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Day
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save Shift
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
