"use client";

import React, { useEffect, useRef, useState } from "react";
import { CalendarDays } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { authFetch, shouldResetModalFields } from "@/lib/client-utils";

interface FileLeaveModalProps {
  open: boolean;
  onClose: () => void;
  todayWorkDate: string;
  leaveTypes: Array<{ id: string; name: string; code: string; isPaid: boolean }>;
  onFiled: () => Promise<void>;
}

export function FileLeaveModal({
  open,
  onClose,
  todayWorkDate,
  leaveTypes,
  onFiled,
}: FileLeaveModalProps) {
  const { toast } = useToast();
  const [leaveTypeId, setLeaveTypeId] = useState("");
  const [startDate, setStartDate] = useState(todayWorkDate);
  const [endDate, setEndDate] = useState(todayWorkDate);
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<{
    daysCount: number;
    availableDays: number | null;
    error?: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = shouldResetModalFields(prevOpenRef.current, open);
    prevOpenRef.current = open;
    if (justOpened) {
      setStartDate(todayWorkDate);
      setEndDate(todayWorkDate);
      setReason("");
      if (leaveTypes.length > 0) {
        setLeaveTypeId((prev) => prev || leaveTypes[0].id);
      }
    }
  }, [open, todayWorkDate, leaveTypes]);

  useEffect(() => {
    if (!open || !startDate || !endDate || !leaveTypeId) return;
    const ctrl = new AbortController();
    authFetch(
      `/api/leaves/preview?startDate=${startDate}&endDate=${endDate}&leaveTypeId=${leaveTypeId}`,
      { signal: ctrl.signal }
    )
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          setPreview({ daysCount: 0, availableDays: null, error: data.error });
        } else {
          setPreview({
            daysCount: data.daysCount,
            availableDays: data.availableDays,
          });
        }
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [open, startDate, endDate, leaveTypeId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await authFetch("/api/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leaveTypeId, startDate, endDate, reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to file leave");
      toast("Leave request submitted for approval");
      await onFiled();
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to file leave", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="File a Leave Request"
      description="Full-day leave request within a single calendar year."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Leave Type
          </label>
          <select
            required
            value={leaveTypeId}
            onChange={(e) => setLeaveTypeId(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
          >
            {leaveTypes.map((lt) => (
              <option key={lt.id} value={lt.id}>
                {lt.name} ({lt.code}) {lt.isPaid ? "" : "— Unpaid"}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Start Date
            </label>
            <input
              type="date"
              required
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (e.target.value > endDate) setEndDate(e.target.value);
              }}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              End Date
            </label>
            <input
              type="date"
              required
              min={startDate}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
        </div>

        {preview && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center justify-between ${
              preview.error
                ? "border-rose-200 bg-rose-50 text-rose-700"
                : "border-slate-200 bg-slate-50 text-slate-700"
            }`}
          >
            {preview.error ? (
              <span>{preview.error}</span>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <CalendarDays className="h-3.5 w-3.5 text-indigo-600" />
                  Working days counted:{" "}
                  <strong className="text-slate-950 tabular-nums">
                    {preview.daysCount} day{preview.daysCount === 1 ? "" : "s"}
                  </strong>
                </span>
                <span className="text-slate-500 tabular-nums">
                  {preview.availableDays === null
                    ? "Unlimited (Unpaid)"
                    : `Available: ${preview.availableDays}d`}
                </span>
              </>
            )}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Reason <span className="text-rose-500">*</span>
          </label>
          <textarea
            rows={3}
            required
            minLength={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Share a brief note for your reviewer..."
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={busy}
            disabled={Boolean(preview?.error) || preview?.daysCount === 0}
          >
            Submit Leave Request
          </Button>
        </div>
      </form>
    </Modal>
  );
}
