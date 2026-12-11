"use client";

import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Pencil, UserCheck, UserX, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/ToastProvider";
import { lockBodyScroll } from "@/lib/overlay-utils";
import type { LeaveBalanceView } from "@/lib/leave-service";
import type { UserRowDto } from "./UserFormModal";

type UserDetailPayload = {
  user: UserRowDto & { canAdjustBalances: boolean };
  year: number;
  balances: LeaveBalanceView[];
  recentAttendance: Array<{
    id: string;
    workDate: string;
    status: string;
    isLate: boolean;
    lateMinutes: number;
    isUndertime: boolean;
    undertimeMinutes: number;
  }>;
  recentLeaves: Array<{
    id: string;
    leaveTypeName: string;
    startDate: string;
    endDate: string;
    daysCount: number;
    status: string;
  }>;
};

export function EmployeeDetailDrawer({
  userId,
  onClose,
  onEditUser,
  onMutated,
}: {
  userId: string | null;
  onClose: () => void;
  onEditUser: (user: UserRowDto) => void;
  onMutated: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [detail, setDetail] = useState<UserDetailPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [adjusting, setAdjusting] = useState<LeaveBalanceView | null>(null);
  const [newAlloc, setNewAlloc] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [busy, setBusy] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/users/${userId}`, { cache: "no-store" });
      if (res.ok) {
        setDetail(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (userId) {
      setAdjusting(null);
      loadDetail();
    } else {
      setDetail(null);
    }
  }, [userId, loadDetail]);

  useEffect(() => {
    if (!userId) return;
    const unlockScroll = lockBodyScroll();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector('[data-modal-overlay="true"]')) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      unlockScroll();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [userId, onClose]);

  if (!userId || typeof document === "undefined") return null;

  async function toggleActive() {
    if (!detail) return;
    const next = !detail.user.isActive;
    if (
      !next &&
      !window.confirm(
        `Deactivate ${detail.user.name}? Their active sessions will be signed out immediately.`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/users/${detail.user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      toast(next ? "Account reactivated" : "Account deactivated & sessions revoked");
      await loadDetail();
      await onMutated();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveBalance(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !adjusting) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/users/${detail.user.id}/leave-balances`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leaveTypeId: adjusting.leaveTypeId,
          year: detail.year,
          allocatedDays: Number(newAlloc),
          reason: adjustReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to adjust balance");
      toast("Leave balance updated and logged");
      setAdjusting(null);
      setAdjustReason("");
      await loadDetail();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed", "error");
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex justify-end bg-slate-950/45 backdrop-blur-[2px] animate-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl animate-modal-panel">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {detail?.user.name ?? "Loading..."}
            </h3>
            {detail && (
              <p className="text-xs text-slate-500">
                {detail.user.employeeCode} • {detail.user.jobTitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading || !detail ? (
            <p className="text-sm text-slate-400">Loading profile...</p>
          ) : (
            <>
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={detail.user.role} />
                  <Badge tone={detail.user.isActive ? "emerald" : "rose"}>
                    {detail.user.isActive ? "Active" : "Inactive"}
                  </Badge>
                  <Badge tone="slate">{detail.user.departmentName}</Badge>
                </div>
                <div className="text-xs text-slate-600 space-y-1">
                  <p>
                    <span className="text-slate-400">Email:</span> {detail.user.email}
                  </p>
                  <p>
                    <span className="text-slate-400">Hire Date:</span>{" "}
                    {detail.user.hireDate.slice(0, 10)}
                  </p>
                  {typeof detail.user.monthlySalary === "number" && (
                    <p className="tabular-nums">
                      <span className="text-slate-400">Monthly Base Salary:</span>{" "}
                      <strong className="text-slate-800">
                        {detail.user.monthlySalary.toLocaleString()}
                      </strong>
                    </p>
                  )}
                </div>
                {detail.user.canEdit && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onEditUser(detail.user)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit Profile
                    </Button>
                    <Button
                      size="sm"
                      variant={detail.user.isActive ? "danger" : "primary"}
                      loading={busy}
                      onClick={toggleActive}
                    >
                      {detail.user.isActive ? (
                        <>
                          <UserX className="h-3.5 w-3.5" />
                          Deactivate
                        </>
                      ) : (
                        <>
                          <UserCheck className="h-3.5 w-3.5" />
                          Reactivate
                        </>
                      )}
                    </Button>
                  </div>
                )}
              </div>

              {/* Leave Balances with Audited Adjustment */}
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2.5">
                  {detail.year} Leave Balances
                </h4>
                <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80">
                  {detail.balances.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between px-4 py-3 text-sm"
                    >
                      <div>
                        <p className="font-medium text-slate-800">{b.leaveTypeName}</p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          Used {b.usedDays}d • Pending {b.pendingDays}d • Allocated{" "}
                          {b.allocatedDays}d
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 tabular-nums">
                          {b.availableDays === null ? "∞" : `${b.availableDays}d left`}
                        </span>
                        {detail.user.canAdjustBalances && b.isPaid && (
                          <button
                            type="button"
                            onClick={() => {
                              setAdjusting(b);
                              setNewAlloc(String(b.allocatedDays));
                              setAdjustReason("");
                            }}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            Adjust
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {adjusting && (
                  <form
                    onSubmit={handleSaveBalance}
                    className="mt-3 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3"
                  >
                    <p className="text-xs font-semibold text-slate-900">
                      Adjust {adjusting.leaveTypeName} Allocation ({detail.year})
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">
                          New Total Days (min {adjusting.usedDays + adjusting.pendingDays})
                        </label>
                        <input
                          type="number"
                          step="1"
                          min={adjusting.usedDays + adjusting.pendingDays}
                          max={365}
                          required
                          value={newAlloc}
                          onChange={(e) => setNewAlloc(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">
                          Audit Reason *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g., Mid-year pro-rating"
                          value={adjustReason}
                          onChange={(e) => setAdjustReason(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setAdjusting(null)}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" size="sm" loading={busy}>
                        Save Adjustment
                      </Button>
                    </div>
                  </form>
                )}
              </div>

              {/* Recent Attendance */}
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2.5">
                  Recent Attendance
                </h4>
                <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80">
                  {detail.recentAttendance.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between px-4 py-2.5 text-xs"
                    >
                      <span className="font-medium text-slate-800 tabular-nums">
                        {a.workDate}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={a.status} />
                        {a.isLate && <Badge tone="amber">Late {a.lateMinutes}m</Badge>}
                        {a.isUndertime && (
                          <Badge tone="amber">UT {a.undertimeMinutes}m</Badge>
                        )}
                      </div>
                    </div>
                  ))}
                  {detail.recentAttendance.length === 0 && (
                    <p className="p-4 text-xs text-slate-400">No attendance logged yet.</p>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
