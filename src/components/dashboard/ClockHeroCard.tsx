"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  LogIn,
  LogOut,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { UndertimeModal } from "./UndertimeModal";
import { authFetch } from "@/lib/client-utils";
import type { TodayAttendanceState } from "@/lib/attendance-engine";

interface ClockHeroCardProps {
  userName: string;
  timezone: string;
  effectiveNowIso: string;
  isSimulated: boolean;
  todayState: TodayAttendanceState;
  onRefresh: () => Promise<void>;
}

function formatClockFull(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(date);
}

function formatTimeShort(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

function formatDateBanner(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function formatHHmm(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
}

function formatWorked(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

export function ClockHeroCard({
  userName,
  timezone,
  effectiveNowIso,
  isSimulated,
  todayState,
  onRefresh,
}: ClockHeroCardProps) {
  const { toast } = useToast();
  const [anchorServerMs, setAnchorServerMs] = useState(() => new Date(effectiveNowIso).getTime());
  const [anchorClientMs, setAnchorClientMs] = useState(() => Date.now());
  const [displayDate, setDisplayDate] = useState(() => new Date(effectiveNowIso));
  const [busy, setBusy] = useState(false);

  const [undertimePrompt, setUndertimePrompt] = useState<{
    undertimeMinutes: number;
    scheduledEndAt: string;
    serverTime: string;
  } | null>(null);

  useEffect(() => {
    const serverMs = new Date(effectiveNowIso).getTime();
    setAnchorServerMs(serverMs);
    setAnchorClientMs(Date.now());
    setDisplayDate(new Date(serverMs));
  }, [effectiveNowIso]);

  useEffect(() => {
    const timer = setInterval(() => {
      const elapsed = isSimulated ? 0 : Date.now() - anchorClientMs;
      setDisplayDate(new Date(anchorServerMs + elapsed));
    }, 1000);
    return () => clearInterval(timer);
  }, [anchorServerMs, anchorClientMs, isSimulated]);

  const firstName = userName.split(" ")[0];

  async function handleClockIn() {
    setBusy(true);
    try {
      const res = await authFetch("/api/attendance/clock-in", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to clock in");
      const rec = data.record;
      toast(
        rec.isLate
          ? `Clocked in — marked Late (${rec.lateMinutes} min${rec.lateMinutes === 1 ? "" : "s"})`
          : "Clocked in on time!",
        rec.isLate ? "info" : "success"
      );
      await onRefresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Clock-in failed", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleClockOutAttempt() {
    setBusy(true);
    try {
      const res = await authFetch("/api/attendance/clock-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (res.status === 409 && data.requiresUndertimeConfirmation) {
        setUndertimePrompt({
          undertimeMinutes: data.undertimeMinutes,
          scheduledEndAt: data.scheduledEndAt,
          serverTime: data.serverTime,
        });
        return;
      }
      if (!res.ok) throw new Error(data.error || "Unable to clock out");
      toast("Clocked out cleanly — shift completed!");
      await onRefresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Clock-out failed", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmUndertime(reason: string) {
    setBusy(true);
    try {
      const res = await authFetch("/api/attendance/clock-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmUndertime: true,
          undertimeReason: reason || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to complete clock-out");
      setUndertimePrompt(null);
      toast(
        `Clocked out with ${data.record.undertimeMinutes}m undertime recorded`,
        "info"
      );
      await onRefresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Clock-out failed", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section
        aria-label="Clock In and Clock Out"
        className="relative overflow-hidden rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-sm"
      >
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full opacity-[0.06] blur-2xl"
          style={{ backgroundColor: "var(--brand-color)" }}
        />

        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          {/* Left: Live Clock & Shift */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-slate-500">
                Welcome back, <span className="font-semibold text-slate-900">{firstName}</span>
              </span>
              {isSimulated && (
                <Badge tone="amber">
                  <Sparkles className="h-3 w-3" />
                  Demo Clock Active
                </Badge>
              )}
            </div>

            <div>
              <p className="text-4xl sm:text-5xl font-bold tracking-tight text-slate-950 tabular-nums">
                {formatClockFull(displayDate, timezone)}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                {formatDateBanner(displayDate, timezone)}{" "}
                <span className="text-slate-300">•</span>{" "}
                <span className="text-slate-400">{timezone}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {todayState.holiday && (
                <Badge
                  tone={todayState.holiday.type === "REGULAR" ? "rose" : "violet"}
                >
                  <Sparkles className="h-3 w-3" />
                  {todayState.holiday.name} · {todayState.holiday.payTag}
                </Badge>
              )}
              {todayState.schedule && !todayState.schedule.isRestDay ? (
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 tabular-nums">
                  <Clock className="h-3.5 w-3.5 text-slate-500" />
                  Shift: {formatHHmm(todayState.schedule.startTime)} –{" "}
                  {formatHHmm(todayState.schedule.endTime)}
                  {todayState.schedule.isOvernight && (
                    <span className="ml-1 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                      Overnight
                    </span>
                  )}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600">
                  <CalendarCheck2 className="h-3.5 w-3.5 text-slate-400" />
                  {todayState.mode === "ON_LEAVE"
                    ? `Approved Leave: ${todayState.leaveInfo?.leaveTypeName}`
                    : todayState.mode === "REST_DAY"
                      ? "Scheduled Rest Day"
                      : "No shift plotted today"}
                </span>
              )}

              {todayState.record && (
                <>
                  <Badge tone={todayState.record.status === "COMPLETED" ? "emerald" : "indigo"}>
                    In: {formatTimeShort(todayState.record.clockInAt, timezone)}
                  </Badge>
                  {todayState.record.clockOutAt && (
                    <Badge tone="emerald">
                      Out: {formatTimeShort(todayState.record.clockOutAt, timezone)}
                    </Badge>
                  )}
                  {todayState.record.isLate && (
                    <Badge tone="amber">Late · {todayState.record.lateMinutes}m</Badge>
                  )}
                  {!todayState.record.isLate && (
                    <Badge tone="emerald">On Time</Badge>
                  )}
                  {todayState.record.isUndertime && (
                    <Badge tone="amber">
                      Undertime · {todayState.record.undertimeMinutes}m
                    </Badge>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Right: Primary Clock In / Clock Out Action */}
          <div className="flex flex-col items-stretch sm:items-end gap-3 lg:min-w-[280px]">
            {todayState.mode === "CAN_CLOCK_IN" && (
              <>
                <Button
                  size="lg"
                  loading={busy}
                  onClick={handleClockIn}
                  className="w-full sm:w-auto min-w-[220px] shadow-md"
                >
                  <LogIn className="h-5 w-5" />
                  Clock In Now
                </Button>
                <p className="text-xs text-slate-500 sm:text-right max-w-xs">
                  {todayState.message}
                </p>
              </>
            )}

            {todayState.mode === "CLOCKED_IN" && (
              <>
                <Button
                  size="lg"
                  variant="secondary"
                  loading={busy}
                  onClick={handleClockOutAttempt}
                  className="w-full sm:w-auto min-w-[220px] !border-slate-300 !bg-slate-900 !text-white hover:!bg-slate-800 shadow-md"
                >
                  <LogOut className="h-5 w-5" />
                  Clock Out
                </Button>
                <p className="text-xs text-slate-500 sm:text-right max-w-xs">
                  {todayState.message}
                </p>
              </>
            )}

            {todayState.mode === "COMPLETED" && todayState.record && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-5 py-4 text-left sm:text-right">
                <div className="flex items-center sm:justify-end gap-2 text-emerald-800 font-semibold text-sm">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Shift Completed
                </div>
                <p className="mt-1 text-xs text-emerald-700 tabular-nums">
                  Total worked: {formatWorked(todayState.record.workedMinutes)}
                </p>
                {todayState.record.undertimeReason && (
                  <p className="mt-1 text-[11px] text-amber-800">
                    Note: {todayState.record.undertimeReason}
                  </p>
                )}
              </div>
            )}

            {todayState.mode === "MISSED_CLOCK_OUT" && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-5 py-4 text-left sm:text-right max-w-sm">
                <div className="flex items-center sm:justify-end gap-2 text-amber-900 font-semibold text-sm">
                  <AlertCircle className="h-4 w-4 text-amber-600" />
                  Missed Clock-Out
                </div>
                <p className="mt-1 text-xs text-amber-800">{todayState.message}</p>
              </div>
            )}

            {["ON_LEAVE", "NO_SCHEDULE", "REST_DAY", "TOO_EARLY", "SHIFT_ENDED"].includes(
              todayState.mode
            ) && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 px-5 py-4 text-left sm:text-right max-w-sm">
                <div className="flex items-center sm:justify-end gap-2 text-slate-800 font-semibold text-sm">
                  <AlertCircle className="h-4 w-4 text-slate-500" />
                  {todayState.mode === "ON_LEAVE"
                    ? "On Approved Leave"
                    : todayState.mode === "REST_DAY"
                      ? "Rest Day"
                      : todayState.mode === "TOO_EARLY"
                        ? "Clock-In Not Open Yet"
                        : todayState.mode === "SHIFT_ENDED"
                          ? "Shift Window Ended"
                          : "No Shift Assigned"}
                </div>
                <p className="mt-1 text-xs text-slate-500">{todayState.message}</p>
              </div>
            )}
          </div>
        </div>
      </section>

      <UndertimeModal
        open={undertimePrompt !== null}
        onClose={() => setUndertimePrompt(null)}
        onConfirm={handleConfirmUndertime}
        undertimeMinutes={undertimePrompt?.undertimeMinutes ?? 0}
        scheduledEndLabel={
          undertimePrompt
            ? formatTimeShort(undertimePrompt.scheduledEndAt, timezone)
            : ""
        }
        currentTimeLabel={
          undertimePrompt
            ? formatTimeShort(undertimePrompt.serverTime, timezone)
            : ""
        }
        loading={busy}
      />
    </>
  );
}
