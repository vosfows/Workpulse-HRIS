"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Moon,
  Sparkles,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { authFetch } from "@/lib/client-utils";
import type { PhHoliday } from "@/lib/ph-holidays";
import type { ScheduleCellDto } from "./PlotShiftModal";

type MonthCalendarPayload = {
  month: string;
  firstDate: string;
  lastDate: string;
  gridDates: string[];
  todayWorkDate: string;
  timezone: string;
  employee: {
    id: string;
    employeeCode: string;
    name: string;
    role: string;
    jobTitle: string;
    departmentName: string;
  };
  schedulesByDate: Record<string, ScheduleCellDto>;
  leavesByDate: Record<string, { leaveTypeName: string; code: string }>;
  attendanceByDate: Record<
    string,
    {
      id: string;
      status: string;
      isLate: boolean;
      lateMinutes: number;
      isUndertime: boolean;
      undertimeMinutes: number;
      clockInAt: string;
      clockOutAt: string | null;
    }
  >;
  holidaysByDate: Record<string, PhHoliday>;
  phHolidaysEnabled: boolean;
  summary: {
    workdaysCount: number;
    restDaysCount: number;
    leaveDaysCount: number;
    phHolidaysCount: number;
    holidayShiftsCount: number;
  };
};

const WEEKDAY_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function shiftMonth(monthYYYYMM: string, delta: number): string {
  const [y, m] = monthYYYYMM.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonthTitle(monthYYYYMM: string): string {
  const [y, m] = monthYYYYMM.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

function formatTimeShort(iso: string | null, tz: string): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

function formatHHmm(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
}

export function MonthlyScheduleCalendar() {
  const [month, setMonth] = useState("");
  const [data, setData] = useState<MonthCalendarPayload | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (targetMonth?: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ view: "month" });
      if (targetMonth) params.set("month", targetMonth);
      const res = await authFetch(`/api/schedules?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json: MonthCalendarPayload = await res.json();
        setData(json);
        setMonth(json.month);
        setSelectedDate((prev) => {
          if (prev && prev >= json.firstDate && prev <= json.lastDate) return prev;
          if (json.todayWorkDate >= json.firstDate && json.todayWorkDate <= json.lastDate) {
            return json.todayWorkDate;
          }
          return json.firstDate;
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(month || undefined);
    const onClockChange = () => load(month || undefined);
    window.addEventListener("hris:clock-changed", onClockChange);
    return () => window.removeEventListener("hris:clock-changed", onClockChange);
  }, [load, month]);

  const monthHolidays = data
    ? Object.values(data.holidaysByDate)
        .filter((h) => h.date >= data.firstDate && h.date <= data.lastDate)
        .sort((a, b) => a.date.localeCompare(b.date))
    : [];

  const selectedSched = data && selectedDate ? data.schedulesByDate[selectedDate] : null;
  const selectedLeave = data && selectedDate ? data.leavesByDate[selectedDate] : null;
  const selectedAtt = data && selectedDate ? data.attendanceByDate[selectedDate] : null;
  const selectedHoliday = data && selectedDate ? data.holidaysByDate[selectedDate] : null;

  return (
    <div className="space-y-5">
      {/* Month Navigation + Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-2xl border border-sky-200/70 bg-white/90 p-1 shadow-2xs">
            <button
              type="button"
              onClick={() => data && setMonth(shiftMonth(data.month, -1))}
              className="rounded-xl p-1.5 text-slate-600 transition hover:bg-sky-50 hover:text-sky-700 cursor-pointer"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[152px] px-3 text-center text-sm font-bold text-slate-900">
              {data ? formatMonthTitle(data.month) : "Loading..."}
            </span>
            <button
              type="button"
              onClick={() => data && setMonth(shiftMonth(data.month, 1))}
              className="rounded-xl p-1.5 text-slate-600 transition hover:bg-sky-50 hover:text-sky-700 cursor-pointer"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setMonth("")}
          >
            Today
          </Button>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
          {data?.phHolidaysEnabled !== false && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                Regular Holiday (2x Pay)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-violet-500" />
                Special Non-Working (+30%)
              </span>
            </>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
            Work Shift
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
            Approved Leave
          </span>
        </div>
      </div>

      {/* Compact Month Summary Cards */}
      {data && (
        <div
          className={`grid grid-cols-2 gap-3 ${
            data.phHolidaysEnabled ? "sm:grid-cols-5" : "sm:grid-cols-3"
          }`}
        >
          <Card className="px-4 py-3">
            <p className="text-[11px] font-medium text-slate-500">Plotted Shifts</p>
            <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
              {data.summary.workdaysCount}
            </p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-[11px] font-medium text-slate-500">Rest Days</p>
            <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
              {data.summary.restDaysCount}
            </p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-[11px] font-medium text-slate-500">Approved Leave</p>
            <p className="mt-1 text-xl font-bold text-sky-700 tabular-nums">
              {data.summary.leaveDaysCount}
            </p>
          </Card>
          {data.phHolidaysEnabled && (
            <>
              <Card className="px-4 py-3">
                <p className="text-[11px] font-medium text-slate-500">PH Holidays</p>
                <p className="mt-1 text-xl font-bold text-rose-700 tabular-nums">
                  {data.summary.phHolidaysCount}
                </p>
              </Card>
              <Card className="px-4 py-3 col-span-2 sm:col-span-1">
                <p className="text-[11px] font-medium text-slate-500">Holiday Shifts</p>
                <p className="mt-1 text-xl font-bold text-amber-700 tabular-nums">
                  {data.summary.holidayShiftsCount}
                </p>
              </Card>
            </>
          )}
        </div>
      )}

      {/* Main Calendar + Day Inspector */}
      <div className="grid gap-5 xl:grid-cols-4">
        <Card className="xl:col-span-3 overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/90 text-center text-xs font-semibold text-slate-500">
            {WEEKDAY_HEADERS.map((d) => (
              <div key={d} className="py-2.5">
                {d}
              </div>
            ))}
          </div>

          {loading && !data ? (
            <div className="p-12 text-center text-sm text-slate-400">
              Loading calendar...
            </div>
          ) : (
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
              {(data?.gridDates ?? []).map((date) => {
                const inMonth =
                  data !== null && date >= data.firstDate && date <= data.lastDate;
                const isToday = date === data?.todayWorkDate;
                const isSelected = date === selectedDate;
                const dayNum = Number(date.slice(8, 10));
                const sched = data?.schedulesByDate[date];
                const leave = data?.leavesByDate[date];
                const att = data?.attendanceByDate[date];
                const holiday = data?.holidaysByDate[date];
                const isHolidayWork =
                  Boolean(holiday) && Boolean(sched) && !sched?.isRestDay && !leave;

                return (
                  <button
                    key={date}
                    type="button"
                    onClick={() => setSelectedDate(date)}
                    className={`min-h-[106px] sm:min-h-[120px] p-2 text-left flex flex-col gap-1 transition cursor-pointer relative ${
                      !inMonth
                        ? "bg-slate-50/70 text-slate-400"
                        : holiday?.type === "REGULAR"
                          ? "bg-rose-50/35 hover:bg-rose-50/60"
                          : holiday?.type === "SPECIAL_NON_WORKING"
                            ? "bg-violet-50/30 hover:bg-violet-50/55"
                            : "bg-white hover:bg-slate-50/70"
                    } ${
                      isSelected
                        ? "ring-2 ring-inset ring-indigo-500 z-10"
                        : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                          isToday
                            ? "bg-[var(--brand-color)] text-white"
                            : inMonth
                              ? "text-slate-800"
                              : "text-slate-400"
                        }`}
                      >
                        {dayNum}
                      </span>
                      {holiday && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-bold tracking-tight uppercase ${
                            holiday.type === "REGULAR"
                              ? "bg-rose-100 text-rose-700"
                              : "bg-violet-100 text-violet-700"
                          }`}
                        >
                          {holiday.type === "REGULAR" ? "2x" : "+30%"}
                        </span>
                      )}
                    </div>

                    {holiday && (
                      <p
                        title={`${holiday.name} (${holiday.payTag})`}
                        className={`truncate rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          holiday.type === "REGULAR"
                            ? "bg-rose-100/80 text-rose-800"
                            : "bg-violet-100/80 text-violet-800"
                        }`}
                      >
                        {holiday.name}
                      </p>
                    )}

                    {leave ? (
                      <span className="truncate rounded-md bg-sky-100/90 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">
                        {leave.code} · On Leave
                      </span>
                    ) : sched?.isRestDay ? (
                      <span className="text-[10px] font-medium text-slate-400 px-1">
                        Rest Day
                      </span>
                    ) : sched ? (
                      <div
                        className={`rounded-md px-1.5 py-1 text-[10px] font-semibold tabular-nums flex items-center justify-between gap-1 ${
                          isHolidayWork
                            ? "bg-amber-100/85 text-amber-950 border border-amber-200"
                            : "bg-indigo-50 text-indigo-800"
                        }`}
                      >
                        <span className="truncate">
                          {sched.startTime}–{sched.endTime}
                        </span>
                        {sched.isOvernight && (
                          <Moon className="h-2.5 w-2.5 shrink-0 text-violet-600" />
                        )}
                      </div>
                    ) : null}

                    {att && (
                      <div className="mt-auto flex flex-wrap gap-1 pt-0.5">
                        {att.isLate && (
                          <span className="rounded bg-amber-100 px-1 text-[9px] font-semibold text-amber-800">
                            Late {att.lateMinutes}m
                          </span>
                        )}
                        {att.isUndertime && (
                          <span className="rounded bg-amber-100 px-1 text-[9px] font-semibold text-amber-800">
                            UT {att.undertimeMinutes}m
                          </span>
                        )}
                        {!att.isLate && !att.isUndertime && (
                          <span className="rounded bg-emerald-100 px-1 text-[9px] font-semibold text-emerald-700">
                            {att.status === "CLOCKED_IN" ? "In" : "Logged"}
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        {/* Right Rail: Selected Day Details + Month's PH Holidays */}
        <div className="space-y-4">
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Selected Day
                </p>
                <p className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
                  {selectedDate || "—"}
                </p>
              </div>
              <CalendarDays className="h-5 w-5 text-slate-400" />
            </div>

            {selectedHoliday && (
              <div
                className={`rounded-xl border p-3.5 space-y-1 ${
                  selectedHoliday.type === "REGULAR"
                    ? "border-rose-200 bg-rose-50/70"
                    : "border-violet-200 bg-violet-50/70"
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <Sparkles
                    className={`h-3.5 w-3.5 ${
                      selectedHoliday.type === "REGULAR"
                        ? "text-rose-600"
                        : "text-violet-600"
                    }`}
                  />
                  <span
                    className={`text-xs font-bold ${
                      selectedHoliday.type === "REGULAR"
                        ? "text-rose-900"
                        : "text-violet-900"
                    }`}
                  >
                    {selectedHoliday.name}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600">
                  {selectedHoliday.type === "REGULAR"
                    ? "Philippine Regular Holiday"
                    : "Special (Non-Working) Day"}{" "}
                  • <strong>{selectedHoliday.payTag}</strong> if worked
                </p>
              </div>
            )}

            {selectedLeave ? (
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5">
                <Badge tone="sky">Approved Leave</Badge>
                <p className="mt-1.5 text-sm font-semibold text-sky-950">
                  {selectedLeave.leaveTypeName}
                </p>
              </div>
            ) : selectedSched?.isRestDay ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5">
                <p className="text-sm font-semibold text-slate-700">Rest Day</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  No work shift scheduled on this date.
                </p>
              </div>
            ) : selectedSched ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <Clock className="h-3.5 w-3.5" />
                    Plotted Shift
                  </span>
                  {selectedHoliday && (
                    <Badge tone={selectedHoliday.type === "REGULAR" ? "rose" : "violet"}>
                      {selectedHoliday.payTag}
                    </Badge>
                  )}
                </div>
                <p className="text-sm font-bold text-slate-900 tabular-nums">
                  {formatHHmm(selectedSched.startTime)} – {formatHHmm(selectedSched.endTime)}
                  {selectedSched.isOvernight && " (+1 day)"}
                </p>
                {selectedSched.notes && (
                  <p className="text-xs text-slate-500">{selectedSched.notes}</p>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-400">No shift plotted for this date.</p>
            )}

            {selectedAtt && data && (
              <div className="rounded-xl border border-slate-200/80 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">Attendance</span>
                  <StatusBadge status={selectedAtt.status} />
                </div>
                <p className="text-xs text-slate-700 tabular-nums">
                  In: <strong>{formatTimeShort(selectedAtt.clockInAt, data.timezone)}</strong>{" "}
                  • Out:{" "}
                  <strong>{formatTimeShort(selectedAtt.clockOutAt, data.timezone)}</strong>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {selectedAtt.isLate && (
                    <Badge tone="amber">Late · {selectedAtt.lateMinutes}m</Badge>
                  )}
                  {selectedAtt.isUndertime && (
                    <Badge tone="amber">Undertime · {selectedAtt.undertimeMinutes}m</Badge>
                  )}
                </div>
              </div>
            )}
          </Card>

          {/* PH Holidays List for Current Month */}
          {data?.phHolidaysEnabled !== false && (
            <Card className="p-5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-3">
                PH Holidays — {data ? formatMonthTitle(data.month) : ""}
              </h3>
              {monthHolidays.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No Philippine holidays in this month.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {monthHolidays.map((h) => {
                    const hasShift =
                      Boolean(data?.schedulesByDate[h.date]) &&
                      !data?.schedulesByDate[h.date].isRestDay &&
                      !data?.leavesByDate[h.date];
                    return (
                      <button
                        key={h.date}
                        type="button"
                        onClick={() => setSelectedDate(h.date)}
                        className="w-full rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-left transition hover:border-slate-200 cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900">
                            {h.name}
                          </span>
                          <span className="text-[11px] font-medium text-slate-400 tabular-nums shrink-0">
                            {h.date.slice(5)}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Badge tone={h.type === "REGULAR" ? "rose" : "violet"}>
                            {h.type === "REGULAR" ? "Regular" : "Special"} · {h.payTag}
                          </Badge>
                          {hasShift && <Badge tone="amber">Scheduled</Badge>}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
