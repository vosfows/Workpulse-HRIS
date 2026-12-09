"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";

export type LeaveRequestItem = {
  id: string;
  employeeName: string;
  employeeCode: string;
  departmentName: string;
  leaveTypeName: string;
  leaveTypeCode: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  reason: string;
  status: string;
  reviewedByName: string | null;
  reviewNote: string | null;
  canReview: boolean;
  canRevoke: boolean;
  canCancel: boolean;
};

interface LeaveReviewModalProps {
  open: boolean;
  onClose: () => void;
  request: LeaveRequestItem | null;
  decision: "APPROVED" | "REJECTED";
  onDone: () => Promise<void>;
}

export function LeaveReviewModal({
  open,
  onClose,
  request,
  decision,
  onDone,
}: LeaveReviewModalProps) {
  const { toast } = useToast();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setNote("");
  }, [open]);

  if (!request) return null;

  const isReject = decision === "REJECTED";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!request) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/leaves/${request.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, reviewNote: note }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to review leave");
      toast(
        isReject
          ? `Rejected ${request.employeeName}'s leave request`
          : `Approved ${request.employeeName}'s leave request`
      );
      await onDone();
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Review failed", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isReject ? "Reject Leave Request" : "Approve Leave Request"}
      description={`${request.employeeName} • ${request.leaveTypeName} (${request.startDate} to ${request.endDate}, ${request.daysCount}d)`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl bg-slate-50 p-3.5 text-xs text-slate-600">
          <p className="font-medium text-slate-800">Employee&apos;s Reason</p>
          <p className="mt-1">{request.reason}</p>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            {isReject ? "Rejection Reason" : "Approval Note (optional)"}{" "}
            {isReject && <span className="text-rose-500">*</span>}
          </label>
          <textarea
            rows={3}
            required={isReject}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              isReject
                ? "Explain briefly why this request cannot be approved..."
                : "Optional note for the employee..."
            }
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={isReject ? "danger" : "primary"}
            loading={busy}
          >
            {isReject ? "Confirm Reject" : "Confirm Approve"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
