"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { authFetch } from "@/lib/client-utils";
import type { AttendanceRequestType } from "@/lib/constants";

export type AttendanceRequestItem = {
  id: string;
  userId: string;
  employeeCode: string;
  employeeName: string;
  departmentName: string;
  type: AttendanceRequestType;
  targetDate: string;
  requestedStartTime: string | null;
  requestedEndTime: string | null;
  requestedHours: number | null;
  disputeCategory: string | null;
  reason: string;
  status: string;
  reviewedByName: string | null;
  reviewNote: string | null;
  createdAt: string;
  canReview: boolean;
  canCancel: boolean;
};

export const REQUEST_TYPE_LABELS: Record<AttendanceRequestType, string> = {
  CHANGE_ATTENDANCE: "Change Attendance",
  CHANGE_SHIFT: "Change Shift",
  OVERTIME: "Overtime",
  RESTDAY_WORK: "Restday Work",
  DISPUTE: "Dispute",
};

export function AttendanceRequestReviewModal({
  open,
  onClose,
  request,
  decision,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  request: AttendanceRequestItem | null;
  decision: "APPROVED" | "REJECTED";
  onDone: () => Promise<void>;
}) {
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
      const res = await authFetch(`/api/attendance-requests/${request.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, reviewNote: note }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to review request");
      toast(
        isReject
          ? `Rejected ${request.employeeName}'s ${REQUEST_TYPE_LABELS[request.type]} request`
          : `Approved ${request.employeeName}'s ${REQUEST_TYPE_LABELS[request.type]} request`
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
      title={`${isReject ? "Reject" : "Approve"} ${REQUEST_TYPE_LABELS[request.type]} Request`}
      description={`${request.employeeName} • ${request.targetDate}${
        request.requestedStartTime && request.requestedEndTime
          ? ` (${request.requestedStartTime}–${request.requestedEndTime})`
          : ""
      }`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl bg-slate-50 p-3.5 text-xs text-slate-600 space-y-1">
          <p className="font-semibold text-slate-800">Employee&apos;s Details</p>
          <p>{request.reason}</p>
          {!isReject && request.type === "CHANGE_ATTENDANCE" && (
            <p className="text-indigo-700 font-medium pt-1">
              Approving will update their attendance log and recalculate late/undertime.
            </p>
          )}
          {!isReject &&
            (request.type === "CHANGE_SHIFT" || request.type === "RESTDAY_WORK") && (
              <p className="text-indigo-700 font-medium pt-1">
                Approving will automatically update their plotted shift schedule for{" "}
                {request.targetDate}.
              </p>
            )}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            {isReject ? "Rejection Reason" : "Resolution / Approval Note (optional)"}{" "}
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
