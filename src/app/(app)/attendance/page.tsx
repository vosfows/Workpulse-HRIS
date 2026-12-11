"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ClipboardList, Download, Pencil, PlusCircle, Search } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import { PageBanner } from "@/components/ui/PageBanner";
import { useToast } from "@/components/ui/ToastProvider";
import { ManualCorrectionModal } from "@/components/attendance/ManualCorrectionModal";
import { authFetch, buildPaginationMeta } from "@/lib/client-utils";
import { getInitials, getPastelAvatarClass } from "@/lib/avatar-utils";
import type { DtrRow } from "@/lib/attendance-engine";

function formatTime(iso: string | null, tz: string): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

function formatWorked(mins: number): string {
  if (!mins) return "—";
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

const PAGE_SIZE = 50;

export default function AttendancePage() {
  const { toast } = useToast();
  const [me, setMe] = useState<{ id: string; role: string } | null>(null);
  const [rows, setRows] = useState<DtrRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [timezone, setTimezone] = useState("Asia/Manila");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [departmentId, setDepartmentId] = useState("");
  const [search, setSearch] = useState("");
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [editRow, setEditRow] = useState<DtrRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (departmentId) params.set("departmentId", departmentId);
      if (search) params.set("search", search);
      params.set("page", String(page));
      params.set("pageSize", String(PAGE_SIZE));

      const [meRes, attRes, deptRes] = await Promise.all([
        authFetch("/api/auth/me", { cache: "no-store" }),
        authFetch(`/api/attendance?${params.toString()}`, { cache: "no-store" }),
        authFetch("/api/departments", { cache: "no-store" }),
      ]);
      if (meRes.ok) {
        const mj = await meRes.json();
        setMe(mj.user);
      }
      if (attRes.ok) {
        const aj = await attRes.json();
        setRows(aj.rows);
        setTotal(aj.total);
        setTimezone(aj.timezone);
        if (!startDate) setStartDate(aj.startDate);
        if (!endDate) setEndDate(aj.endDate);
      } else if (attRes.status !== 401) {
        const errJson = await attRes.json().catch(() => ({}));
        toast(errJson.error || "Unable to load attendance records", "error");
      }
      if (deptRes.ok) {
        const dj = await deptRes.json();
        setDepartments(dj.departments);
      }
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, statusFilter, departmentId, search, page, toast]);

  useEffect(() => {
    load();
    const onClockChange = () => load();
    window.addEventListener("hris:clock-changed", onClockChange);
    return () => window.removeEventListener("hris:clock-changed", onClockChange);
  }, [load]);

  const isManager = me?.role === "SUPER_ADMIN" || me?.role === "ADMIN";

  const exportUrl = (() => {
    const p = new URLSearchParams();
    if (startDate) p.set("startDate", startDate);
    if (endDate) p.set("endDate", endDate);
    if (statusFilter !== "ALL") p.set("status", statusFilter);
    if (departmentId) p.set("departmentId", departmentId);
    if (search) p.set("search", search);
    return `/api/attendance/export?${p.toString()}`;
  })();

  function canAdjustRow(row: DtrRow): boolean {
    if (!me) return false;
    if (row.displayStatus === "ON_LEAVE") return false;
    if (!row.recordId && !row.scheduleId) return false;
    if (me.role === "SUPER_ADMIN") return true;
    if (me.role === "ADMIN") return row.userId !== me.id;
    return false;
  }

  return (
    <div className="space-y-5">
      <PageBanner
        tone="mint"
        icon={<ClipboardList className="h-5 w-5" />}
        title={isManager ? "Daily Time Record (DTR)" : "My Attendance Log"}
        subtitle={
          isManager
            ? "Schedule-joined team attendance, tardiness/undertime tracking, manual corrections, and CSV export."
            : "Inspect your daily clock-ins, clock-outs, worked hours, and PH holiday badges."
        }
      />

      {/* Filter Bar */}
      <Card className="p-4 animate-card-rise stagger-1">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              From
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setPage(1);
                setStartDate(e.target.value);
              }}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              To
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setPage(1);
                setEndDate(e.target.value);
              }}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Status
            </label>
            <Select
              size="sm"
              value={statusFilter}
              onChange={(val) => {
                setPage(1);
                setStatusFilter(val);
              }}
              ariaLabel="Filter by status"
              className="min-w-[165px]"
              options={[
                { value: "ALL", label: "All Statuses" },
                { value: "CLOCKED_IN", label: "Clocked In" },
                { value: "COMPLETED", label: "Completed" },
                { value: "LATE", label: "Late / Tardy" },
                { value: "UNDERTIME", label: "Undertime" },
                { value: "MISSED_CLOCK_OUT", label: "Missed Clock-Out" },
                { value: "ON_LEAVE", label: "On Leave" },
                { value: "NOT_CLOCKED_IN", label: "Not Clocked In" },
                { value: "ABSENT", label: "Absent" },
              ]}
            />
          </div>

          {isManager && (
            <>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Department
                </label>
                <Select
                  size="sm"
                  value={departmentId}
                  onChange={(val) => {
                    setPage(1);
                    setDepartmentId(val);
                  }}
                  ariaLabel="Filter by department"
                  className="min-w-[175px]"
                  options={[
                    { value: "", label: "All Departments" },
                    ...departments.map((d) => ({ value: d.id, label: d.name })),
                  ]}
                />
              </div>
              <div className="relative flex-1 min-w-[180px]">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Search
                </label>
                <Search className="pointer-events-none absolute left-3 bottom-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setPage(1);
                    setSearch(e.target.value);
                  }}
                  placeholder="Name or code..."
                  className="w-full rounded-xl border border-slate-200 pl-8 pr-3 py-1.5 text-sm"
                />
              </div>
            </>
          )}

          <div className="ml-auto">
            <a
              href={exportUrl}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 shadow-xs"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV ({total})
            </a>
          </div>
        </div>
      </Card>

      {/* DTR Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-5 py-3">Date</th>
                {isManager && <th className="px-4 py-3">Employee</th>}
                <th className="px-4 py-3">Shift</th>
                <th className="px-4 py-3">Clock In</th>
                <th className="px-4 py-3">Clock Out</th>
                <th className="px-4 py-3">Worked</th>
                <th className="px-4 py-3">Status & Flags</th>
                {isManager && <th className="px-5 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.rowKey} className="transition-colors hover:bg-emerald-50/25">
                  <td className="px-5 py-3.5 font-medium text-slate-800 tabular-nums whitespace-nowrap">
                    <p>{row.workDate}</p>
                    {row.holidayName && (
                      <span
                        className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          row.holidayType === "REGULAR"
                            ? "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200/80"
                            : "bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-200/80"
                        }`}
                      >
                        {row.holidayName} · {row.holidayPayTag}
                      </span>
                    )}
                  </td>
                  {isManager && (
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ring-1 ring-inset ${getPastelAvatarClass(
                            row.employeeName
                          )}`}
                        >
                          {getInitials(row.employeeName)}
                        </span>
                        <div>
                          <p className="font-medium text-slate-900">{row.employeeName}</p>
                          <p className="text-[11px] text-slate-400">
                            {row.departmentName} • {row.employeeCode}
                          </p>
                        </div>
                      </div>
                    </td>
                  )}
                  <td className="px-4 py-3.5 text-slate-600 tabular-nums whitespace-nowrap">
                    {row.shiftStart && row.shiftEnd
                      ? `${row.shiftStart} – ${row.shiftEnd}`
                      : "—"}
                  </td>
                  <td className="px-4 py-3.5 text-slate-700 tabular-nums whitespace-nowrap">
                    {formatTime(row.clockInAt, timezone)}
                  </td>
                  <td className="px-4 py-3.5 text-slate-700 tabular-nums whitespace-nowrap">
                    {formatTime(row.clockOutAt, timezone)}
                  </td>
                  <td className="px-4 py-3.5 text-slate-600 tabular-nums whitespace-nowrap">
                    {formatWorked(row.workedMinutes)}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge
                        status={row.displayStatus}
                        label={
                          row.displayStatus === "ON_LEAVE" && row.leaveTypeName
                            ? `On Leave (${row.leaveTypeName})`
                            : undefined
                        }
                      />
                      {row.isLate && (
                        <Badge tone="amber">Late · {row.lateMinutes}m</Badge>
                      )}
                      {row.isUndertime && (
                        <Badge tone="amber">UT · {row.undertimeMinutes}m</Badge>
                      )}
                    </div>
                    {(row.undertimeReason || row.adjustmentReason) && (
                      <p className="mt-1 text-[11px] text-slate-400 max-w-xs truncate">
                        {row.adjustmentReason
                          ? `Adjusted: ${row.adjustmentReason}`
                          : `UT Note: ${row.undertimeReason}`}
                      </p>
                    )}
                  </td>
                  {isManager && (
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      {canAdjustRow(row) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditRow(row)}
                        >
                          {row.recordId ? (
                            <>
                              <Pencil className="h-3.5 w-3.5" />
                              Correct
                            </>
                          ) : (
                            <>
                              <PlusCircle className="h-3.5 w-3.5" />
                              Add Log
                            </>
                          )}
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {!loading && rows.length === 0 && (
                <tr>
                  <td colSpan={isManager ? 8 : 6}>
                    <EmptyState
                      title="No attendance records match your filters"
                      description="Try widening the date range or clearing the status filter."
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {total > 0 && (() => {
          const meta = buildPaginationMeta(page, PAGE_SIZE, total);
          return (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
              <span className="tabular-nums">
                Showing {meta.startItem}–{meta.endItem} of {total} rows
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!meta.hasPrev || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </Button>
                <span className="px-1.5 font-medium text-slate-700 tabular-nums">
                  Page {meta.page} / {meta.totalPages}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!meta.hasNext || loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          );
        })()}
      </Card>

      <ManualCorrectionModal
        open={editRow !== null}
        onClose={() => setEditRow(null)}
        row={editRow}
        timezone={timezone}
        onSaved={load}
      />
    </div>
  );
}
