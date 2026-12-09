"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, RotateCcw, X } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/ToastProvider";
import { LeaveBalanceStrip } from "@/components/leaves/LeaveBalanceStrip";
import { FileLeaveModal } from "@/components/leaves/FileLeaveModal";
import {
  LeaveReviewModal,
  type LeaveRequestItem,
} from "@/components/leaves/LeaveReviewModal";
import { authFetch } from "@/lib/client-utils";
import type { LeaveBalanceView } from "@/lib/leave-service";

export default function LeavesPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [role, setRole] = useState("EMPLOYEE");
  const [scope, setScope] = useState<"queue" | "all" | "mine">("mine");
  const [initializedScope, setInitializedScope] = useState(false);
  const [todayWorkDate, setTodayWorkDate] = useState("2026-12-10");
  const [balances, setBalances] = useState<LeaveBalanceView[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<
    Array<{ id: string; name: string; code: string; isPaid: boolean }>
  >([]);
  const [requests, setRequests] = useState<LeaveRequestItem[]>([]);
  const [pendingQueueCount, setPendingQueueCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const [fileOpen, setFileOpen] = useState(false);
  const [reviewState, setReviewState] = useState<{
    request: LeaveRequestItem;
    decision: "APPROVED" | "REJECTED";
  } | null>(null);

  const load = useCallback(async (activeScope?: "queue" | "all" | "mine") => {
    setLoading(true);
    try {
      const meRes = await authFetch("/api/auth/me", { cache: "no-store" });
      let currentRole = role;
      if (meRes.ok) {
        const mj = await meRes.json();
        currentRole = mj.user.role;
        setRole(currentRole);
      }

      const isManager = currentRole === "SUPER_ADMIN" || currentRole === "ADMIN";
      const effectiveScope =
        activeScope ??
        (initializedScope ? scope : isManager ? "queue" : "mine");
      if (!initializedScope) {
        setScope(effectiveScope);
        setInitializedScope(true);
      }

      const res = await authFetch(`/api/leaves?scope=${effectiveScope}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setTodayWorkDate(data.todayWorkDate);
        setBalances(data.balances);
        setLeaveTypes(data.leaveTypes);
        setRequests(data.requests);
        setPendingQueueCount(data.pendingQueueCount);
      }
    } finally {
      setLoading(false);
    }
  }, [role, scope, initializedScope]);

  useEffect(() => {
    load();
  }, [load]);

  const isManager = role === "SUPER_ADMIN" || role === "ADMIN";

  async function handleCancelOrRevoke(req: LeaveRequestItem) {
    const label = req.status === "PENDING" ? "cancel this request" : "revoke this approved leave and restore balance";
    if (!window.confirm(`Are you sure you want to ${label}?`)) return;
    try {
      const res = await authFetch(`/api/leaves/${req.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Action failed");
      toast(req.status === "PENDING" ? "Leave request cancelled" : "Approved leave revoked");
      await load(scope);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed", "error");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Your Leave Balances</h2>
          <p className="text-xs text-slate-500">
            Balances automatically update when leave requests are approved or revoked.
          </p>
        </div>
        <Button onClick={() => setFileOpen(true)}>
          <Plus className="h-4 w-4" />
          File Leave
        </Button>
      </div>

      <LeaveBalanceStrip balances={balances} />

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
        {isManager && (
          <>
            <button
              type="button"
              onClick={() => {
                setScope("queue");
                load("queue");
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                scope === "queue"
                  ? "bg-slate-900 text-white"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              Approval Queue
              {pendingQueueCount > 0 && (
                <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950 tabular-nums">
                  {pendingQueueCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setScope("all");
                load("all");
              }}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                scope === "all"
                  ? "bg-slate-900 text-white"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              All Company Leaves
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => {
            setScope("mine");
            load("mine");
          }}
          className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
            scope === "mine"
              ? "bg-slate-900 text-white"
              : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          My Leave Requests
        </button>
      </div>

      {/* Requests Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
              <tr>
                {scope !== "mine" && <th className="px-5 py-3">Employee</th>}
                <th className="px-5 py-3">Leave Type</th>
                <th className="px-4 py-3">Dates</th>
                <th className="px-4 py-3">Days</th>
                <th className="px-4 py-3">Reason & Notes</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {requests.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/50">
                  {scope !== "mine" && (
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">{r.employeeName}</p>
                      <p className="text-[11px] text-slate-400">
                        {r.departmentName} • {r.employeeCode}
                      </p>
                    </td>
                  )}
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-2">
                      <Badge tone="indigo">{r.leaveTypeCode}</Badge>
                      <span className="font-medium text-slate-800">{r.leaveTypeName}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-slate-700 tabular-nums whitespace-nowrap">
                    {r.startDate === r.endDate
                      ? r.startDate
                      : `${r.startDate} → ${r.endDate}`}
                  </td>
                  <td className="px-4 py-3.5 font-semibold text-slate-800 tabular-nums">
                    {r.daysCount}d
                  </td>
                  <td className="px-4 py-3.5 max-w-xs">
                    <p className="text-slate-700 text-xs line-clamp-2">{r.reason}</p>
                    {r.reviewNote && (
                      <p className="mt-1 text-[11px] text-slate-400">
                        {r.reviewedByName ? `${r.reviewedByName}: ` : "Note: "}
                        {r.reviewNote}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {r.canReview && (
                        <>
                          <Button
                            size="sm"
                            onClick={() =>
                              setReviewState({ request: r, decision: "APPROVED" })
                            }
                          >
                            <Check className="h-3.5 w-3.5" />
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() =>
                              setReviewState({ request: r, decision: "REJECTED" })
                            }
                          >
                            <X className="h-3.5 w-3.5" />
                            Reject
                          </Button>
                        </>
                      )}
                      {r.canCancel && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleCancelOrRevoke(r)}
                        >
                          Cancel
                        </Button>
                      )}
                      {r.canRevoke && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleCancelOrRevoke(r)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Revoke
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && requests.length === 0 && (
                <tr>
                  <td colSpan={scope !== "mine" ? 7 : 6}>
                    <EmptyState
                      title={
                        scope === "queue"
                          ? "All caught up — no pending leave approvals"
                          : "No leave requests yet"
                      }
                      description={
                        scope === "queue"
                          ? "When employees file leave requests, they will appear here for review."
                          : "Use the File Leave button above to submit a new request."
                      }
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <FileLeaveModal
        open={fileOpen}
        onClose={() => setFileOpen(false)}
        todayWorkDate={todayWorkDate}
        leaveTypes={leaveTypes}
        onFiled={async () => {
          await load(scope);
          router.refresh();
        }}
      />

      <LeaveReviewModal
        open={reviewState !== null}
        onClose={() => setReviewState(null)}
        request={reviewState?.request ?? null}
        decision={reviewState?.decision ?? "APPROVED"}
        onDone={async () => {
          await load(scope);
          router.refresh();
        }}
      />
    </div>
  );
}
