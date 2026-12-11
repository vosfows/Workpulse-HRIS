"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Layers,
  Moon,
  Search,
  Table2,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { PageBanner } from "@/components/ui/PageBanner";
import { getInitials, getPastelAvatarClass } from "@/lib/avatar-utils";
import {
  PlotShiftModal,
  type ScheduleCellDto,
  type ShiftTemplateDto,
} from "@/components/schedules/PlotShiftModal";
import { BulkPlotModal } from "@/components/schedules/BulkPlotModal";
import { ShiftTemplatesDrawer } from "@/components/schedules/ShiftTemplatesDrawer";
import { MonthlyScheduleCalendar } from "@/components/schedules/MonthlyScheduleCalendar";
import { authFetch } from "@/lib/client-utils";
import type { PhHoliday } from "@/lib/ph-holidays";

type GridPayload = {
  weekStart: string;
  weekDates: string[];
  todayWorkDate: string;
  employees: Array<{
    id: string;
    employeeCode: string;
    name: string;
    role: string;
    jobTitle: string;
    departmentId: string | null;
    departmentName: string;
    canEdit: boolean;
  }>;
  schedulesByUserDate: Record<string, ScheduleCellDto>;
  leavesByUserDate: Record<string, { leaveTypeName: string; code: string }>;
  attendanceByUserDate: Record<
    string,
    { id: string; status: string; isLate: boolean; isUndertime: boolean }
  >;
  holidaysByDate: Record<string, PhHoliday>;
};

function addDays(workDate: string, delta: number): string {
  const [y, m, d] = workDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

function formatDayHeader(workDate: string): { day: string; num: string } {
  const [y, m, d] = workDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: "UTC",
  }).format(dt);
  const num = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(dt);
  return { day, num };
}

export default function SchedulesPage() {
  const [role, setRole] = useState<string | null>(null);
  const [managerTab, setManagerTab] = useState<"team" | "my-calendar">("team");
  const [weekStart, setWeekStart] = useState<string>("");
  const [departmentId, setDepartmentId] = useState("");
  const [search, setSearch] = useState("");
  const [grid, setGrid] = useState<GridPayload | null>(null);
  const [templates, setTemplates] = useState<ShiftTemplateDto[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);

  const [editTarget, setEditTarget] = useState<{
    employee: { id: string; name: string };
    workDate: string;
  } | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);

  const loadRole = useCallback(async () => {
    const meRes = await authFetch("/api/auth/me", { cache: "no-store" });
    if (meRes.ok) {
      const mj = await meRes.json();
      setRole(mj.user.role);
    }
  }, []);

  const loadTeamGrid = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (weekStart) params.set("weekStart", weekStart);
      if (departmentId) params.set("departmentId", departmentId);
      if (search) params.set("search", search);

      const [gridRes, tplRes, deptRes] = await Promise.all([
        authFetch(`/api/schedules?${params.toString()}`, { cache: "no-store" }),
        authFetch("/api/shift-templates", { cache: "no-store" }),
        authFetch("/api/departments", { cache: "no-store" }),
      ]);
      if (gridRes.ok) {
        const gj = await gridRes.json();
        setGrid(gj);
        if (!weekStart) setWeekStart(gj.weekStart);
      }
      if (tplRes.ok) {
        const tj = await tplRes.json();
        setTemplates(tj.templates);
      }
      if (deptRes.ok) {
        const dj = await deptRes.json();
        setDepartments(dj.departments);
      }
    } finally {
      setLoading(false);
    }
  }, [weekStart, departmentId, search]);

  useEffect(() => {
    loadRole();
  }, [loadRole]);

  const isManager = role === "SUPER_ADMIN" || role === "ADMIN";

  useEffect(() => {
    if (isManager && managerTab === "team") {
      loadTeamGrid();
    }
  }, [isManager, managerTab, loadTeamGrid]);

  if (role === null) {
    return (
      <div className="h-96 animate-pulse rounded-2xl bg-white border border-slate-200" />
    );
  }

  // Employees always see the Monthly Schedule Calendar with PH Holidays
  if (!isManager) {
    return (
      <div className="space-y-5">
        <PageBanner
          tone="sky"
          icon={<CalendarDays className="h-5 w-5" />}
          title="My Schedule"
          subtitle="Monthly shift calendar, approved leaves, and official Philippine Holidays with Double Pay badges."
        />
        <MonthlyScheduleCalendar />
      </div>
    );
  }

  const editKey = editTarget ? `${editTarget.employee.id}:${editTarget.workDate}` : "";

  return (
    <div className="space-y-5">
      <PageBanner
        tone="sky"
        icon={<CalendarDays className="h-5 w-5" />}
        title="Team Schedules & Calendar"
        subtitle="Plot weekly shifts, apply shift templates, and track Philippine Regular & Special Holidays."
        action={
          managerTab === "team" ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setTemplatesOpen(true)}
              >
                <Layers className="h-3.5 w-3.5" />
                Shift Templates
              </Button>
              <Button size="sm" onClick={() => setBulkOpen(true)}>
                <CalendarPlus className="h-3.5 w-3.5" />
                Bulk Plot
              </Button>
            </>
          ) : undefined
        }
      />

      {/* Manager View Switcher: Team Weekly Grid | My Calendar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1.5 rounded-2xl border border-sky-200/70 bg-white/80 p-1 shadow-2xs backdrop-blur-sm">
          <button
            type="button"
            onClick={() => setManagerTab("team")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
              managerTab === "team"
                ? "bg-sky-100 text-sky-900 shadow-2xs ring-1 ring-inset ring-sky-200/80"
                : "text-slate-600 hover:bg-sky-50/50 hover:text-slate-900"
            }`}
          >
            <Table2 className="h-3.5 w-3.5" />
            Team Weekly Grid
          </button>
          <button
            type="button"
            onClick={() => setManagerTab("my-calendar")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
              managerTab === "my-calendar"
                ? "bg-sky-100 text-sky-900 shadow-2xs ring-1 ring-inset ring-sky-200/80"
                : "text-slate-600 hover:bg-sky-50/50 hover:text-slate-900"
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            My Calendar
          </button>
        </div>
      </div>

      {managerTab === "my-calendar" ? (
        <MonthlyScheduleCalendar />
      ) : (
        <>
          {/* Week Navigation & Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
                <button
                  type="button"
                  onClick={() => grid && setWeekStart(addDays(grid.weekStart, -7))}
                  className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                  aria-label="Previous week"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="px-3 text-xs font-semibold text-slate-800 tabular-nums">
                  {grid ? `${grid.weekDates[0]} – ${grid.weekDates[6]}` : "Loading week..."}
                </span>
                <button
                  type="button"
                  onClick={() => grid && setWeekStart(addDays(grid.weekStart, 7))}
                  className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                  aria-label="Next week"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setWeekStart("")}>
                This Week
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[190px]">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search employee..."
                  className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <Select
                size="sm"
                value={departmentId}
                onChange={setDepartmentId}
                ariaLabel="Filter by department"
                className="min-w-[175px]"
                options={[
                  { value: "", label: "All Departments" },
                  ...departments.map((d) => ({ value: d.id, label: d.name })),
                ]}
              />
            </div>
          </div>

          {/* Weekly Schedule Grid with PH Holiday Headers */}
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs text-slate-500">
                    <th className="sticky left-0 z-10 min-w-[200px] bg-slate-50/95 px-5 py-3.5 font-semibold text-slate-700 border-r border-slate-200/70">
                      Employee
                    </th>
                    {(grid?.weekDates ?? []).map((date) => {
                      const { day, num } = formatDayHeader(date);
                      const isToday = date === grid?.todayWorkDate;
                      const holiday = grid?.holidaysByDate?.[date];
                      return (
                        <th
                          key={date}
                          className={`min-w-[132px] px-2.5 py-3 text-center font-medium ${
                            holiday?.type === "REGULAR"
                              ? "bg-rose-50/70 text-rose-800"
                              : holiday?.type === "SPECIAL_NON_WORKING"
                                ? "bg-violet-50/70 text-violet-800"
                                : isToday
                                  ? "bg-indigo-50/70 text-indigo-700"
                                  : ""
                          }`}
                        >
                          <p className="text-[11px] uppercase tracking-wide">{day}</p>
                          <p className="mt-0.5 text-xs font-semibold tabular-nums">{num}</p>
                          {holiday && (
                            <p
                              title={`${holiday.name} (${holiday.payTag})`}
                              className={`mt-1 truncate rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                holiday.type === "REGULAR"
                                  ? "bg-rose-100 text-rose-800"
                                  : "bg-violet-100 text-violet-800"
                              }`}
                            >
                              {holiday.name} ({holiday.type === "REGULAR" ? "2x" : "+30%"})
                            </p>
                          )}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading && !grid && (
                    <tr>
                      <td colSpan={8} className="px-6 py-10 text-center text-slate-400">
                        Loading schedules...
                      </td>
                    </tr>
                  )}
                  {(grid?.employees ?? []).map((emp) => (
                    <tr key={emp.id} className="transition-colors hover:bg-sky-50/25">
                      <td className="sticky left-0 z-10 bg-white/95 px-5 py-3 border-r border-slate-100">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ring-1 ring-inset ${getPastelAvatarClass(
                              emp.name
                            )}`}
                          >
                            {getInitials(emp.name)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-900">{emp.name}</p>
                            <p className="truncate text-[11px] text-slate-400">
                              {emp.departmentName} • {emp.employeeCode}
                            </p>
                          </div>
                        </div>
                      </td>
                      {(grid?.weekDates ?? []).map((date) => {
                        const key = `${emp.id}:${date}`;
                        const sched = grid?.schedulesByUserDate[key];
                        const leave = grid?.leavesByUserDate[key];
                        const att = grid?.attendanceByUserDate[key];
                        const holiday = grid?.holidaysByDate?.[date];
                        const isToday = date === grid?.todayWorkDate;
                        const isHolidayWork =
                          Boolean(holiday) && Boolean(sched) && !sched?.isRestDay && !leave;

                        return (
                          <td
                            key={key}
                            className={`p-2 align-top ${
                              holiday?.type === "REGULAR"
                                ? "bg-rose-50/25"
                                : holiday?.type === "SPECIAL_NON_WORKING"
                                  ? "bg-violet-50/20"
                                  : isToday
                                    ? "bg-indigo-50/25"
                                    : ""
                            }`}
                          >
                            <button
                              type="button"
                              disabled={!emp.canEdit}
                              onClick={() =>
                                emp.canEdit &&
                                setEditTarget({
                                  employee: { id: emp.id, name: emp.name },
                                  workDate: date,
                                })
                              }
                              className={`w-full min-h-[64px] rounded-xl border p-2 text-left transition ${
                                leave
                                  ? "border-sky-200 bg-sky-50/70"
                                  : sched?.isRestDay
                                    ? "border-slate-200/80 bg-slate-50 text-slate-400"
                                    : isHolidayWork
                                      ? "border-amber-300 bg-amber-50/70 hover:border-amber-400 shadow-2xs"
                                      : sched
                                        ? "border-indigo-200/80 bg-white hover:border-indigo-400 shadow-2xs"
                                        : "border-dashed border-slate-200 hover:border-slate-300 hover:bg-slate-50/70"
                              } ${emp.canEdit ? "cursor-pointer" : "cursor-default"}`}
                            >
                              {leave ? (
                                <div className="space-y-1">
                                  <Badge tone="sky">{leave.code} Leave</Badge>
                                  <p className="text-[10px] text-sky-700 truncate">
                                    {leave.leaveTypeName}
                                  </p>
                                </div>
                              ) : sched?.isRestDay ? (
                                <span className="text-[11px] font-medium text-slate-400">
                                  Rest Day
                                </span>
                              ) : sched ? (
                                <div className="space-y-1">
                                  <p className="text-xs font-semibold text-slate-900 tabular-nums flex items-center gap-1">
                                    {sched.startTime}–{sched.endTime}
                                    {sched.isOvernight && (
                                      <Moon className="h-3 w-3 text-violet-500" />
                                    )}
                                  </p>
                                  {isHolidayWork && holiday && (
                                    <span className="inline-block rounded bg-amber-200/80 px-1 text-[9px] font-bold text-amber-950">
                                      {holiday.type === "REGULAR" ? "2x Holiday" : "+30% Holiday"}
                                    </span>
                                  )}
                                  {att && (
                                    <div className="flex flex-wrap gap-1">
                                      {att.isLate && (
                                        <span className="rounded bg-amber-100 px-1 text-[10px] font-medium text-amber-800">
                                          Late
                                        </span>
                                      )}
                                      {att.isUndertime && (
                                        <span className="rounded bg-amber-100 px-1 text-[10px] font-medium text-amber-800">
                                          UT
                                        </span>
                                      )}
                                      {!att.isLate && !att.isUndertime && (
                                        <span className="rounded bg-emerald-100 px-1 text-[10px] font-medium text-emerald-700">
                                          Logged
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  {sched.notes && (
                                    <p className="truncate text-[10px] text-slate-400">
                                      {sched.notes}
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <span className="text-[11px] text-slate-300">
                                  {emp.canEdit ? "+ Plot" : "—"}
                                </span>
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <PlotShiftModal
            open={editTarget !== null}
            onClose={() => setEditTarget(null)}
            employee={editTarget?.employee ?? null}
            workDate={editTarget?.workDate ?? ""}
            existing={editKey ? grid?.schedulesByUserDate[editKey] ?? null : null}
            hasAttendance={editKey ? Boolean(grid?.attendanceByUserDate[editKey]) : false}
            templates={templates}
            onSaved={loadTeamGrid}
          />

          {grid && (
            <>
              <BulkPlotModal
                open={bulkOpen}
                onClose={() => setBulkOpen(false)}
                defaultStartDate={grid.weekDates[0]}
                defaultEndDate={grid.weekDates[6]}
                employees={grid.employees}
                departments={departments}
                templates={templates}
                onSaved={loadTeamGrid}
              />
              <ShiftTemplatesDrawer
                open={templatesOpen}
                onClose={() => setTemplatesOpen(false)}
                templates={templates}
                onChanged={loadTeamGrid}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
