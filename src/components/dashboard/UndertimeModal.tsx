"use client";

import React, { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";

interface UndertimeModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
  undertimeMinutes: number;
  scheduledEndLabel: string;
  currentTimeLabel: string;
  loading: boolean;
}

function formatDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} min${m === 1 ? "" : "s"}`;
  if (m === 0) return `${h} hr${h === 1 ? "" : "s"}`;
  return `${h}h ${m}m`;
}

export function UndertimeModal({
  open,
  onClose,
  onConfirm,
  undertimeMinutes,
  scheduledEndLabel,
  currentTimeLabel,
  loading,
}: UndertimeModalProps) {
  const [reason, setReason] = useState("");

  async function handleConfirm() {
    await onConfirm(reason);
    setReason("");
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Clocking out now will mean undertime"
      description="You are clocking out before your scheduled shift ends."
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="text-sm text-amber-950">
            <p className="font-medium">
              Clocking out at <span className="font-semibold tabular-nums">{currentTimeLabel}</span>{" "}
              will be recorded as{" "}
              <span className="font-semibold tabular-nums">
                {formatDuration(undertimeMinutes)} of undertime
              </span>
              .
            </p>
            <p className="mt-1 text-xs text-amber-800">
              Your plotted shift ends at{" "}
              <span className="font-semibold tabular-nums">{scheduledEndLabel}</span>.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
            <p className="text-[11px] text-slate-500">Shift Ends</p>
            <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">
              {scheduledEndLabel}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
            <p className="text-[11px] text-slate-500">Current Time</p>
            <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">
              {currentTimeLabel}
            </p>
          </div>
          <div className="rounded-xl bg-amber-50 p-3 border border-amber-200/70">
            <p className="text-[11px] text-amber-700">Undertime</p>
            <p className="mt-0.5 text-sm font-semibold text-amber-900 tabular-nums">
              {formatDuration(undertimeMinutes)}
            </p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Reason for early clock-out (optional)
          </label>
          <textarea
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g., Medical appointment, family errand..."
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={loading}>
            Cancel — Keep Working
          </Button>
          <Button
            type="button"
            variant="warning"
            loading={loading}
            onClick={handleConfirm}
          >
            Confirm Clock Out (Undertime)
          </Button>
        </div>
      </div>
    </Modal>
  );
}
