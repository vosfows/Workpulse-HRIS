"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, CalendarOff, CheckCircle2, Clock4, Users } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { getInitials, getPastelAvatarClass } from "@/lib/avatar-utils";
import type { DtrRow } from "@/lib/attendance-engine";

interface TeamPulseProps {
  timezone: string;
  teamPulse: {
    scheduledToday: number;
    clockedInOrCompleted: number;
    lateToday: number;
    undertimeToday: number;
    onLeaveToday: number;
    pendingLeavesCount: number;
  };
  todayTeamRows: DtrRow[];
}

function formatTime(iso: string | null, tz: string): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

export function TeamPulseSection({
  timezone,
  teamPulse,
  todayTeamRows,
}: TeamPulseProps) {
  const stats = [
    {
      label: "Present Today",
      value: `${teamPulse.clockedInOrCompleted}/${teamPulse.scheduledToday}`,
      icon: Users,
      tone: "text-indigo-700 bg-indigo-100/90",
      cardBg: "border-indigo-200/60 bg-gradient-to-br from-indigo-50/60 via-white to-white",
      stagger: "stagger-1",
    },
    {
      label: "Late / Tardy",
      value: teamPulse.lateToday,
      icon: Clock4,
      tone: "text-amber-700 bg-amber-100/90",
      cardBg: "border-amber-200/65 bg-gradient-to-br from-amber-50/60 via-white to-white",
      stagger: "stagger-2",
    },
    {
      label: "On Approved Leave",
      value: teamPulse.onLeaveToday,
      icon: CalendarOff,
      tone: "text-sky-700 bg-sky-100/90",
      cardBg: "border-sky-200/65 bg-gradient-to-br from-sky-50/60 via-white to-white",
      stagger: "stagger-3",
    },
    {
      label: "Pending Requests",
      value: teamPulse.pendingLeavesCount,
      icon: CheckCircle2,
      tone: "text-emerald-700 bg-emerald-100/90",
      cardBg: "border-emerald-200/65 bg-gradient-to-br from-emerald-50/60 via-white to-white",
      stagger: "stagger-4",
      href: "/requests",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => {
          const Icon = s.icon;
          const inner = (
            <Card
              interactive
              className={`group p-5 animate-card-rise ${s.cardBg} ${s.stagger}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">{s.label}</span>
                <span
                  className={`rounded-xl p-2 transition-transform duration-150 group-hover:scale-110 ${s.tone}`}
                >
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline justify-between">
                <p className="text-2xl font-bold text-slate-900 tabular-nums">
                  {s.value}
                </p>
                {s.href && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 transition-transform duration-150 group-hover:translate-x-0.5">
                    Review <ArrowRight className="h-3 w-3" />
                  </span>
                )}
              </div>
            </Card>
          );
          return s.href ? (
            <Link key={s.label} href={s.href}>
              {inner}
            </Link>
          ) : (
            <div key={s.label}>{inner}</div>
          );
        })}
      </div>

      <Card className="overflow-hidden animate-card-rise stagger-2">
        <CardHeader
          icon={<Users className="h-4 w-4" />}
          title="Today's Team Attendance"
          subtitle="Live schedule-joined attendance pulse across active shifts"
          action={
            <Link
              href="/attendance"
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Open Full DTR <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/70 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-6 py-3">Employee</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Shift</th>
                <th className="px-4 py-3">Clock In</th>
                <th className="px-4 py-3">Clock Out</th>
                <th className="px-6 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {todayTeamRows.map((row) => (
                <tr key={row.rowKey} className="transition-colors hover:bg-indigo-50/25">
                  <td className="px-6 py-3.5">
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ring-1 ring-inset ${getPastelAvatarClass(
                          row.employeeName
                        )}`}
                      >
                        {getInitials(row.employeeName)}
                      </span>
                      <div>
                        <p className="font-medium text-slate-900">{row.employeeName}</p>
                        <p className="text-xs text-slate-400">{row.employeeCode}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-slate-600">{row.departmentName}</td>
                  <td className="px-4 py-3.5 text-slate-600 tabular-nums">
                    {row.shiftStart && row.shiftEnd
                      ? `${row.shiftStart} – ${row.shiftEnd}`
                      : "—"}
                  </td>
                  <td className="px-4 py-3.5 text-slate-700 tabular-nums">
                    {formatTime(row.clockInAt, timezone)}
                  </td>
                  <td className="px-4 py-3.5 text-slate-700 tabular-nums">
                    {formatTime(row.clockOutAt, timezone)}
                  </td>
                  <td className="px-6 py-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={row.displayStatus} />
                      {row.isLate && (
                        <Badge tone="amber">Late · {row.lateMinutes}m</Badge>
                      )}
                      {row.isUndertime && (
                        <Badge tone="amber">UT · {row.undertimeMinutes}m</Badge>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {todayTeamRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-sm text-slate-500">
                    No shifts plotted for today yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
