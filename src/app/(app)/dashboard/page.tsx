"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, CalendarOff, CheckCircle2, Clock4 } from "lucide-react";
import { ClockHeroCard } from "@/components/dashboard/ClockHeroCard";
import { TeamPulseSection } from "@/components/dashboard/TeamPulseSection";
import { AnnouncementsSection } from "@/components/dashboard/AnnouncementsSection";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { authFetch } from "@/lib/client-utils";
import type { DtrRow, TodayAttendanceState } from "@/lib/attendance-engine";

type TodayPayload = {
  effectiveNow: string;
  isSimulated: boolean;
  demoMode: boolean;
  settings: {
    companyName: string;
    timezone: string;
    lateGraceMinutes: number;
    undertimeCutoffOffsetMinutes: number;
  };
  todayWorkDate: string;
  todayState: TodayAttendanceState;
  employeeSummary: {
    daysPresentThisMonth: number;
    lateCountThisMonth: number;
    undertimeCountThisMonth: number;
    totalPaidLeaveRemaining: number;
    upcomingSchedules: Array<{
      id: string;
      workDate: string;
      startTime: string;
      endTime: string;
      isRestDay: boolean;
      isOvernight: boolean;
    }>;
    recentRecords: Array<{
      id: string;
      workDate: string;
      clockInAt: string;
      clockOutAt: string | null;
      status: string;
      isLate: boolean;
      lateMinutes: number;
      isUndertime: boolean;
      undertimeMinutes: number;
    }>;
  };
  teamPulse: {
    scheduledToday: number;
    clockedInOrCompleted: number;
    lateToday: number;
    undertimeToday: number;
    onLeaveToday: number;
    pendingLeavesCount: number;
  } | null;
  todayTeamRows: DtrRow[] | null;
};

function formatTime(iso: string | null, tz: string): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

export default function DashboardPage() {
  const [me, setMe] = useState<{ name: string; role: string } | null>(null);
  const [data, setData] = useState<TodayPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [meRes, todayRes] = await Promise.all([
        authFetch("/api/auth/me", { cache: "no-store" }),
        authFetch("/api/attendance/today", { cache: "no-store" }),
      ]);
      if (meRes.ok) {
        const meJson = await meRes.json();
        setMe(meJson.user);
      }
      if (todayRes.ok) {
        const todayJson = await todayRes.json();
        setData(todayJson);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const onClockChange = () => load();
    window.addEventListener("hris:clock-changed", onClockChange);
    return () => window.removeEventListener("hris:clock-changed", onClockChange);
  }, [load]);

  if (loading || !data || !me) {
    return (
      <div className="space-y-6">
        <div className="h-52 animate-pulse rounded-[2rem] bg-gradient-to-r from-indigo-50/80 via-white to-emerald-50/70 border border-indigo-100/80" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-28 animate-pulse rounded-2xl bg-white/90 border border-indigo-100/70"
            />
          ))}
        </div>
      </div>
    );
  }

  const tz = data.settings.timezone;

  return (
    <div className="space-y-6">
      {/* Clock-In-First Hero — Always the very first element shown after login */}
      <ClockHeroCard
        userName={me.name}
        timezone={tz}
        effectiveNowIso={data.effectiveNow}
        isSimulated={data.isSimulated}
        todayState={data.todayState}
        onRefresh={load}
      />

      {/* Company Events & Announcements */}
      <AnnouncementsSection
        canManage={me.role === "SUPER_ADMIN" || me.role === "ADMIN"}
      />

      {/* Admin / Super Admin Team Pulse */}
      {data.teamPulse && data.todayTeamRows && (
        <TeamPulseSection
          timezone={tz}
          teamPulse={data.teamPulse}
          todayTeamRows={data.todayTeamRows}
        />
      )}

      {/* Personal Summary (shown cleanly for Employees, and compactly below for everyone) */}
      {me.role === "EMPLOYEE" && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Card
              interactive
              className="group p-5 border-emerald-200/60 bg-gradient-to-br from-emerald-50/55 via-white to-white animate-card-rise stagger-1"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">
                  Days Present (Month)
                </span>
                <span className="rounded-xl bg-emerald-100/90 p-2 text-emerald-700 transition-transform duration-150 group-hover:scale-110">
                  <CheckCircle2 className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-2xl font-bold text-slate-900 tabular-nums">
                {data.employeeSummary.daysPresentThisMonth}
              </p>
            </Card>
            <Card
              interactive
              className="group p-5 border-amber-200/65 bg-gradient-to-br from-amber-50/55 via-white to-white animate-card-rise stagger-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">Late Instances</span>
                <span className="rounded-xl bg-amber-100/90 p-2 text-amber-700 transition-transform duration-150 group-hover:scale-110">
                  <Clock4 className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-2xl font-bold text-slate-900 tabular-nums">
                {data.employeeSummary.lateCountThisMonth}
              </p>
            </Card>
            <Card
              interactive
              className="group p-5 border-orange-200/65 bg-gradient-to-br from-orange-50/55 via-white to-white animate-card-rise stagger-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">
                  Undertime Instances
                </span>
                <span className="rounded-xl bg-orange-100/90 p-2 text-orange-700 transition-transform duration-150 group-hover:scale-110">
                  <Clock4 className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-2xl font-bold text-slate-900 tabular-nums">
                {data.employeeSummary.undertimeCountThisMonth}
              </p>
            </Card>
            <Link href="/requests?tab=leave" className="block">
              <Card
                interactive
                className="group p-5 border-sky-200/70 bg-gradient-to-br from-sky-50/60 via-white to-indigo-50/30 animate-card-rise stagger-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600">
                    Paid Leave Remaining
                  </span>
                  <span className="rounded-xl bg-sky-100/90 p-2 text-sky-700 transition-transform duration-150 group-hover:scale-110">
                    <CalendarOff className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-3 flex items-baseline justify-between">
                  <p className="text-2xl font-bold text-slate-900 tabular-nums">
                    {data.employeeSummary.totalPaidLeaveRemaining}d
                  </p>
                  <span className="text-xs font-semibold text-indigo-600 transition-transform duration-150 group-hover:translate-x-0.5">
                    File Leave →
                  </span>
                </div>
              </Card>
            </Link>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Upcoming Shifts"
                subtitle="Your plotted schedule for the next 7 days"
                action={
                  <Link
                    href="/schedules"
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600"
                  >
                    Full Schedule <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                }
              />
              <div className="divide-y divide-slate-100">
                {data.employeeSummary.upcomingSchedules.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between px-6 py-3.5 text-sm"
                  >
                    <div className="flex items-center gap-2.5">
                      <CalendarDays className="h-4 w-4 text-slate-400" />
                      <span className="font-medium text-slate-800 tabular-nums">
                        {s.workDate}
                      </span>
                      {s.workDate === data.todayWorkDate && (
                        <Badge tone="indigo">Today</Badge>
                      )}
                    </div>
                    {s.isRestDay ? (
                      <Badge tone="slate">Rest Day</Badge>
                    ) : (
                      <span className="text-slate-600 tabular-nums">
                        {s.startTime} – {s.endTime}
                        {s.isOvernight ? " (+1d)" : ""}
                      </span>
                    )}
                  </div>
                ))}
                {data.employeeSummary.upcomingSchedules.length === 0 && (
                  <p className="px-6 py-8 text-center text-sm text-slate-500">
                    No upcoming shifts plotted yet.
                  </p>
                )}
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Recent Attendance"
                subtitle="Your latest clock-in and clock-out logs"
                action={
                  <Link
                    href="/attendance"
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600"
                  >
                    View All <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                }
              />
              <div className="divide-y divide-slate-100">
                {data.employeeSummary.recentRecords.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-3 px-6 py-3.5 text-sm"
                  >
                    <div>
                      <p className="font-medium text-slate-800 tabular-nums">
                        {r.workDate}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {formatTime(r.clockInAt, tz)} – {formatTime(r.clockOutAt, tz)}
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <StatusBadge status={r.status} />
                      {r.isLate && <Badge tone="amber">Late · {r.lateMinutes}m</Badge>}
                      {r.isUndertime && (
                        <Badge tone="amber">UT · {r.undertimeMinutes}m</Badge>
                      )}
                    </div>
                  </div>
                ))}
                {data.employeeSummary.recentRecords.length === 0 && (
                  <p className="px-6 py-8 text-center text-sm text-slate-500">
                    No attendance logs recorded yet.
                  </p>
                )}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
