"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CalendarClock,
  CalendarOff,
  Check,
  Clock,
  Plus,
  RotateCcw,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/ToastProvider";
import { authFetch } from "@/lib/client-utils";
import type { AttendanceRequestType } from "@/lib/constants";
import type { LeaveBalanceView } from "@/lib/leave-service";
import type { ShiftTemplateDto } from "@/components/schedules/PlotShiftModal";
import { LeaveBalanceStrip } from "@/components/leaves/LeaveBalanceStrip";
import { FileLeaveModal } from "@/components/leaves/FileLeaveModal";
import {
  LeaveReviewModal,
  type LeaveRequestItem,
} from "@/components/leaves/LeaveReviewModal";
import { AttendanceRequestModal } from "@/components/requests/AttendanceRequestModal";
import {
  AttendanceRequestReviewModal,
  REQUEST_TYPE_LABELS,
  type AttendanceRequestItem,
} from "@/components/requests/AttendanceRequestReviewModal";

type RequestSubTab =
  | "CHANGE_ATTENDANCE"
  | "CHANGE_SHIFT"
  | "LEAVE"
  | "OVERTIME"
  | "RESTDAY_WORK"
  | "DISPUTE";

const SUB_TABS: Array<{
  id: RequestSubTab;
  label: string;
  short: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "CHANGE_ATTENDANCE", label: "Change Attendance", short: "Change Attendance", icon: Wrench },
  { id: "CHANGE_SHIFT", label: "Change Shift", short: "Change Shift", icon: CalendarClock },
  { id: "LEAVE", label: "Leave Request", short: "Leave", icon: CalendarOff },
  { id: "OVERTIME", label: "Overtime Request", short: "Overtime", icon: Clock },
  { id: "RESTDAY_WORK", label: "Restday Work", short: "Restday Work", icon: Sparkles },
  { id: "DISPUTE", label: "Dispute Request", short: "Dispute", icon: AlertCircle },
];

function RequestsWorkspaceInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const initialTabParam = searchParams.get("tab")?.toLowerCase();
  const [role, setRole] = useState<string | null>(null);
  const [topView, setTopView] = useState<"mine" | "queue" | "all">("mine");
  const [initializedView, setInitializedView] = useState(false);
  const [subTab, setSubTab] = useState<RequestSubTab>(
    initialTabParam === "leave" ? "LEAVE" : "CHANGE_ATTENDANCE"
  );
  const [queueTypeFilter, setQueueTypeFilter] = useState<string>("ALL");

  const [todayWorkDate, setTodayWorkDate] = useState("2026-12-10");
  const [balances, setBalances] = useState<LeaveBalanceView[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<
    Array<{ id: string; name: string; code: string; isPaid: boolean }>
  >([]);
  const [templates, setTemplates] = useState<ShiftTemplateDto[]>([]);

  const [leaveRequests, setLeaveRequests] = useState<LeaveRequestItem[]>([]);
  const [attRequests, setAttRequests] = useState<AttendanceRequestItem[]>([]);
  const [pendingTotal, setPendingTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [fileLeaveOpen, setFileLeaveOpen] = useState(false);
  const [fileAttOpen, setFileAttOpen] = useState(false);
  const [leaveReview, setLeaveReview] = useState<{
    request: LeaveRequestItem;
    decision: "APPROVED" | "REJECTED";
  } | null>(null);
  const [attReview, setAttReview] = useState<{
    request: AttendanceRequestItem;
    decision: "APPROVED" | "REJECTED";
  } | null>(null);

  const load = useCallback(
    async (explicitView?: "mine" | "queue" | "all") => {
      setLoading(true);
      try {
        const meRes = await authFetch("/api/auth/me", { cache: "no-store" });
        let currentRole = role ?? "EMPLOYEE";
        if (meRes.ok) {
          const mj = await meRes.json();
          currentRole = mj.user.role;
          setRole(currentRole);
        }

        const isManager = currentRole === "SUPER_ADMIN" || currentRole === "ADMIN";
        const effectiveView =
          explicitView ??
          (initializedView
            ? topView
            : isManager && initialTabParam !== "leave"
              ? "queue"
              : "mine");
        if (!initializedView) {
          setTopView(effectiveView);
          setInitializedView(true);
        }

        const [leaveRes, attRes, tplRes] = await Promise.all([
          authFetch(`/api/leaves?scope=${effectiveView}`, { cache: "no-store" }),
          authFetch(`/api/attendance-requests?scope=${effectiveView}`, {
            cache: "no-store",
          }),
          authFetch("/api/shift-templates", { cache: "no-store" }),
        ]);

        if (leaveRes.ok) {
          const lj = await leaveRes.json();
          setTodayWorkDate(lj.todayWorkDate);
          setBalances(lj.balances);
          setLeaveTypes(lj.leaveTypes);
          setLeaveRequests(lj.requests);
        }
        if (attRes.ok) {
          const aj = await attRes.json();
          setAttRequests(aj.requests);
          setPendingTotal(aj.counts?.totalPending ?? 0);
        }
        if (tplRes.ok) {
          const tj = await tplRes.json();
          setTemplates(tj.templates);
        }
      } finally {
        setLoading(false);
      }
    },
    [role, topView, initializedView, initialTabParam]
  );

  useEffect(() => {
    load();
  }, [load]);

  const isManager = role === "SUPER_ADMIN" || role === "ADMIN";

  async function handleCancelLeave(req: LeaveRequestItem) {
    const msg =
      req.status === "PENDING"
        ? "Cancel this pending leave request?"
        : "Revoke this approved leave and restore balance?";
    if (!window.confirm(msg)) return;
    const res = await authFetch(`/api/leaves/${req.id}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Action failed", "error");
      return;
    }
    toast(req.status === "PENDING" ? "Leave request cancelled" : "Approved leave revoked");
    await load(topView);
    router.refresh();
  }

  async function handleCancelAtt(req: AttendanceRequestItem) {
    if (!window.confirm("Cancel this pending request?")) return;
    const res = await authFetch(`/api/attendance-requests/${req.id}/cancel`, {
      method: "POST",
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Cancel failed", "error");
      return;
    }
    toast("Request cancelled");
    await load(topView);
    router.refresh();
  }

  const filteredMyAtt = attRequests.filter((r) => r.type === subTab);

  // Unified queue/all items combining Leaves + all 5 AttendanceRequest types
  const unifiedManagerRows = [
    ...leaveRequests.map((l) => ({
      kind: "LEAVE" as const,
      id: l.id,
      typeKey: "LEAVE",
      typeLabel: `Leave (${l.leaveTypeCode})`,
      employeeName: l.employeeName,
      employeeCode: l.employeeCode,
      departmentName: l.departmentName,
      dateSummary:
        l.startDate === l.endDate
          ? `${l.startDate} (${l.daysCount}d)`
          : `${l.startDate} → ${l.endDate} (${l.daysCount}d)`,
      detail: l.reason,
      reviewNote: l.reviewNote,
      reviewedByName: l.reviewedByName,
      status: l.status,
      createdAt: l.startDate,
      rawLeave: l,
      rawAtt: null as AttendanceRequestItem | null,
    })),
    ...attRequests.map((a) => ({
      kind: "ATTENDANCE" as const,
      id: a.id,
      typeKey: a.type,
      typeLabel: REQUEST_TYPE_LABELS[a.type],
      employeeName: a.employeeName,
      employeeCode: a.employeeCode,
      departmentName: a.departmentName,
      dateSummary:
        a.type === "DISPUTE"
          ? `${a.targetDate} • ${a.disputeCategory?.replace(/_/g, " ") ?? ""}`
          : `${a.targetDate} (${a.requestedStartTime ?? ""}–${a.requestedEndTime ?? ""}${
              a.requestedHours ? ` · ${a.requestedHours}h` : ""
            })`,
      detail: a.reason,
      reviewNote: a.reviewNote,
      reviewedByName: a.reviewedByName,
      status: a.status,
      createdAt: a.createdAt,
      rawLeave: null as LeaveRequestItem | null,
      rawAtt: a,
    })),
  ].filter((row) => queueTypeFilter === "ALL" || row.typeKey === queueTypeFilter);

  return (
    <div className="space-y-6">
      {/* Top Manager View Switcher */}
      {isManager && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setTopView("queue");
                load("queue");
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                topView === "queue"
                  ? "bg-slate-900 text-white"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              Approval Queue
              {pendingTotal > 0 && (
                <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950 tabular-nums">
                  {pendingTotal}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setTopView("all");
                load("all");
              }}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                topView === "all"
                  ? "bg-slate-900 text-white"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              All Company Requests
            </button>
            <button
              type="button"
              onClick={() => {
                setTopView("mine");
                load("mine");
              }}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                topView === "mine"
                  ? "bg-slate-900 text-white"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              My Attendance Requests
            </button>
          </div>

          {topView !== "mine" && (
            <Select
              size="sm"
              value={queueTypeFilter}
              onChange={setQueueTypeFilter}
              ariaLabel="Filter request type"
              className="min-w-[195px]"
              options={[
                { value: "ALL", label: "All Request Types" },
                { value: "CHANGE_ATTENDANCE", label: "Change Attendance" },
                { value: "CHANGE_SHIFT", label: "Change Shift" },
                { value: "LEAVE", label: "Leave Request" },
                { value: "OVERTIME", label: "Overtime Request" },
                { value: "RESTDAY_WORK", label: "Restday Work" },
                { value: "DISPUTE", label: "Dispute Request" },
              ]}
            />
          )}
        </div>
      )}

      {/* Manager Unified Approval Queue / All Requests Table */}
      {isManager && topView !== "mine" ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">Employee</th>
                  <th className="px-4 py-3">Request Type</th>
                  <th className="px-4 py-3">Date & Window</th>
                  <th className="px-4 py-3">Details</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {unifiedManagerRows.map((row) => (
                  <tr key={`${row.kind}-${row.id}`} className="hover:bg-slate-50/50">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">{row.employeeName}</p>
                      <p className="text-[11px] text-slate-400">
                        {row.departmentName} • {row.employeeCode}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge
                        tone={
                          row.typeKey === "LEAVE"
                            ? "sky"
                            : row.typeKey === "DISPUTE"
                              ? "rose"
                              : "indigo"
                        }
                      >
                        {row.typeLabel}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-slate-700 tabular-nums whitespace-nowrap">
                      {row.dateSummary}
                    </td>
                    <td className="px-4 py-3.5 max-w-xs">
                      <p className="text-xs text-slate-700 line-clamp-2">{row.detail}</p>
                      {row.reviewNote && (
                        <p className="mt-1 text-[11px] text-slate-400">
                          {row.reviewedByName ? `${row.reviewedByName}: ` : "Note: "}
                          {row.reviewNote}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {row.rawLeave?.canReview && (
                          <>
                            <Button
                              size="sm"
                              onClick={() =>
                                setLeaveReview({
                                  request: row.rawLeave!,
                                  decision: "APPROVED",
                                })
                              }
                            >
                              <Check className="h-3.5 w-3.5" />
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() =>
                                setLeaveReview({
                                  request: row.rawLeave!,
                                  decision: "REJECTED",
                                })
                              }
                            >
                              <X className="h-3.5 w-3.5" />
                              Reject
                            </Button>
                          </>
                        )}
                        {row.rawLeave?.canRevoke && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleCancelLeave(row.rawLeave!)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Revoke
                          </Button>
                        )}
                        {row.rawAtt?.canReview && (
                          <>
                            <Button
                              size="sm"
                              onClick={() =>
                                setAttReview({
                                  request: row.rawAtt!,
                                  decision: "APPROVED",
                                })
                              }
                            >
                              <Check className="h-3.5 w-3.5" />
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() =>
                                setAttReview({
                                  request: row.rawAtt!,
                                  decision: "REJECTED",
                                })
                              }
                            >
                              <X className="h-3.5 w-3.5" />
                              Reject
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!loading && unifiedManagerRows.length === 0 && (
                  <tr>
                    <td colSpan={6}>
                      <EmptyState
                        title={
                          topView === "queue"
                            ? "All caught up — no pending requests to review"
                            : "No company requests found"
                        }
                        description="Employee leave, attendance, shift, overtime, restday work, and dispute requests appear here."
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        /* My Attendance Requests — 6 Sub-Tabs */
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                My Attendance Requests
              </h2>
              <p className="text-xs text-slate-500">
                File and track attendance corrections, shift changes, leaves, overtime, restday work, and disputes.
              </p>
            </div>
            <Button
              onClick={() =>
                subTab === "LEAVE" ? setFileLeaveOpen(true) : setFileAttOpen(true)
              }
            >
              <Plus className="h-4 w-4" />
              New {SUB_TABS.find((t) => t.id === subTab)?.short}
            </Button>
          </div>

          {/* 6 Sub-Tabs Pill Bar */}
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-2xs">
            {SUB_TABS.map((t) => {
              const Icon = t.icon;
              const active = subTab === t.id;
              const pendingInTab =
                t.id === "LEAVE"
                  ? leaveRequests.filter((r) => r.status === "PENDING").length
                  : attRequests.filter((r) => r.type === t.id && r.status === "PENDING")
                      .length;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "bg-slate-900 text-white shadow-xs"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                  {pendingInTab > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {pendingInTab}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {subTab === "LEAVE" ? (
            <div className="space-y-5">
              <LeaveBalanceStrip balances={balances} />
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Leave Type</th>
                        <th className="px-4 py-3">Dates</th>
                        <th className="px-4 py-3">Days</th>
                        <th className="px-4 py-3">Reason & Notes</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {leaveRequests.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50/50">
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-2">
                              <Badge tone="indigo">{r.leaveTypeCode}</Badge>
                              <span className="font-medium text-slate-800">
                                {r.leaveTypeName}
                              </span>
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
                            <p className="text-xs text-slate-700 line-clamp-2">{r.reason}</p>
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
                          <td className="px-5 py-3.5 text-right">
                            {r.canCancel && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => handleCancelLeave(r)}
                              >
                                Cancel
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                      {!loading && leaveRequests.length === 0 && (
                        <tr>
                          <td colSpan={6}>
                            <EmptyState
                              title="No leave requests yet"
                              description="Click New Leave above to submit a leave request."
                            />
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Target Date</th>
                      <th className="px-4 py-3">
                        {subTab === "DISPUTE" ? "Category" : "Requested Time"}
                      </th>
                      <th className="px-4 py-3">Reason & HR Note</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredMyAtt.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/50">
                        <td className="px-5 py-3.5 font-medium text-slate-800 tabular-nums whitespace-nowrap">
                          {r.targetDate}
                        </td>
                        <td className="px-4 py-3.5 text-xs font-medium text-slate-700 tabular-nums whitespace-nowrap">
                          {r.type === "DISPUTE" ? (
                            <Badge tone="rose">
                              {r.disputeCategory?.replace(/_/g, " ") ?? "Dispute"}
                            </Badge>
                          ) : (
                            <>
                              {r.requestedStartTime} – {r.requestedEndTime}
                              {r.requestedHours ? (
                                <Badge tone="indigo" className="ml-2">
                                  {r.requestedHours}h
                                </Badge>
                              ) : null}
                            </>
                          )}
                        </td>
                        <td className="px-4 py-3.5 max-w-sm">
                          <p className="text-xs text-slate-700 line-clamp-2">{r.reason}</p>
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
                        <td className="px-5 py-3.5 text-right">
                          {r.canCancel && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => handleCancelAtt(r)}
                            >
                              Cancel
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {!loading && filteredMyAtt.length === 0 && (
                      <tr>
                        <td colSpan={5}>
                          <EmptyState
                            title={`No ${REQUEST_TYPE_LABELS[subTab]} requests yet`}
                            description="Use the button above to submit a new request."
                          />
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      <FileLeaveModal
        open={fileLeaveOpen}
        onClose={() => setFileLeaveOpen(false)}
        todayWorkDate={todayWorkDate}
        leaveTypes={leaveTypes}
        onFiled={async () => {
          await load(topView);
          router.refresh();
        }}
      />

      {subTab !== "LEAVE" && (
        <AttendanceRequestModal
          open={fileAttOpen}
          onClose={() => setFileAttOpen(false)}
          type={subTab}
          todayWorkDate={todayWorkDate}
          templates={templates}
          onFiled={async () => {
            await load(topView);
            router.refresh();
          }}
        />
      )}

      <LeaveReviewModal
        open={leaveReview !== null}
        onClose={() => setLeaveReview(null)}
        request={leaveReview?.request ?? null}
        decision={leaveReview?.decision ?? "APPROVED"}
        onDone={async () => {
          await load(topView);
          router.refresh();
        }}
      />

      <AttendanceRequestReviewModal
        open={attReview !== null}
        onClose={() => setAttReview(null)}
        request={attReview?.request ?? null}
        decision={attReview?.decision ?? "APPROVED"}
        onDone={async () => {
          await load(topView);
          router.refresh();
        }}
      />
    </div>
  );
}

export default function RequestsPage() {
  return (
    <Suspense
      fallback={
        <div className="h-64 animate-pulse rounded-2xl bg-white border border-slate-200" />
      }
    >
      <RequestsWorkspaceInner />
    </Suspense>
  );
}
