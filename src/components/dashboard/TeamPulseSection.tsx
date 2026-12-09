"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, CalendarOff, CheckCircle2, Clock4, Users } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { StatusBadge } from "@/components/ui/StatusBadge";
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
      tone: "text-indigo-600 bg-indigo-50",
    },
    {
      label: "Late / Tardy",
      value: teamPulse.lateToday,
      icon: Clock4,
      tone: "text-amber-600 bg-amber-50",
    },
    {
      label: "On Approved Leave",
      value: teamPulse.onLeaveToday,
      icon: CalendarOff,
      tone: "text-sky-600 bg-sky-50",
    },
    {
      label: "Pending Requests",
      value: teamPulse.pendingLeavesCount,
      icon: CheckCircle2,
      tone: "text-emerald-600 bg-emerald-50",
      href: "/requests",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => {
          const Icon = s.icon;
          const inner = (
            <Card className="p-5 transition hover:border-slate-300">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{s.label}</span>
                <span className={`rounded-xl p-2 ${s.tone}`}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline justify-between">
                <p className="text-2xl font-bold text-slate-900 tabular-nums">
                  {s.value}
                </p>
                {s.href && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600">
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

      <Card>
        <CardHeader
          title="Today's Team Attendance"
          subtitle="Live schedule-joined attendance pulse across active shifts"
          action={
            <Link
              href="/attendance"
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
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
                <tr key={row.rowKey} className="hover:bg-slate-50/50">
                  <td className="px-6 py-3.5">
                    <p className="font-medium text-slate-900">{row.employeeName}</p>
                    <p className="text-xs text-slate-400">{row.employeeCode}</p>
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
