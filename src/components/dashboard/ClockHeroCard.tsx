"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  LogIn,
  LogOut,
  MoonStar,
  Sparkles,
  Sun,
  Sunset,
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

function getHourInTz(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    hour12: false,
  }).formatToParts(date);
  return Number(parts.find((p) => p.type === "hour")?.value ?? "9");
}

function getGreetingParts(date: Date, timeZone: string): {
  greeting: string;
  Icon: React.ComponentType<{ className?: string }>;
  iconClass: string;
} {
  const hour = getHourInTz(date, timeZone);
  if (hour >= 5 && hour < 12) {
    return {
      greeting: "Good morning",
      Icon: Sun,
      iconClass: "bg-amber-100/90 text-amber-600 ring-amber-200/80",
    };
  }
  if (hour >= 12 && hour < 18) {
    return {
      greeting: "Good afternoon",
      Icon: Sunset,
      iconClass: "bg-orange-100/90 text-orange-600 ring-orange-200/80",
    };
  }
  return {
    greeting: "Good evening",
    Icon: MoonStar,
    iconClass: "bg-indigo-100/90 text-indigo-600 ring-indigo-200/80",
  };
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
  const { greeting, Icon: GreetingIcon, iconClass } = getGreetingParts(
    displayDate,
    timezone
  );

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
        className="relative overflow-hidden rounded-[2rem] border border-indigo-200/70 bg-gradient-to-br from-indigo-50/80 via-white/95 to-emerald-50/65 p-6 sm:p-8 shadow-[0_14px_38px_-20px_rgba(79,70,229,0.22)] animate-card-rise"
      >
        {/* Decorative floating pastel orbs */}
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-indigo-200/40 blur-3xl animate-float-slow" />
        <div className="pointer-events-none absolute -left-16 -bottom-24 h-56 w-56 rounded-full bg-orange-200/35 blur-3xl animate-float-slow" />
        <div className="pointer-events-none absolute right-1/3 -bottom-16 h-44 w-44 rounded-full bg-emerald-200/35 blur-3xl" />

        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          {/* Left: Live Clock & Shift */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ring-1 ring-inset shadow-2xs ${iconClass}`}
              >
                <GreetingIcon className="h-4 w-4" />
              </span>
              <span className="text-sm font-medium text-slate-600">
                {greeting},{" "}
                <span className="font-bold text-slate-900">{firstName}</span>
              </span>
              {todayState.mode === "CLOCKED_IN" && (
                <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200/90">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 animate-pulse-ring" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                  </span>
                  On Shift Now
                </span>
              )}
              {isSimulated && (
                <Badge tone="peach">
                  <Sparkles className="h-3 w-3" />
                  Demo Clock Active
                </Badge>
              )}
            </div>

            <div>
              <p className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-950 tabular-nums">
                {formatClockFull(displayDate, timezone)}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {formatDateBanner(displayDate, timezone)}{" "}
                <span className="text-indigo-300">•</span>{" "}
                <span className="text-slate-400">{timezone}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {todayState.holiday && (
                <Badge
                  tone={todayState.holiday.type === "REGULAR" ? "rose" : "lavender"}
                >
                  <Sparkles className="h-3 w-3" />
                  {todayState.holiday.name} · {todayState.holiday.payTag}
                </Badge>
              )}
              {todayState.schedule && !todayState.schedule.isRestDay ? (
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/85 px-3 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-indigo-100 shadow-2xs tabular-nums">
                  <Clock className="h-3.5 w-3.5 text-indigo-500" />
                  Shift: {formatHHmm(todayState.schedule.startTime)} –{" "}
                  {formatHHmm(todayState.schedule.endTime)}
                  {todayState.schedule.isOvernight && (
                    <span className="ml-1 rounded-md bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                      Overnight
                    </span>
                  )}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/85 px-3 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-200/80">
                  <CalendarCheck2 className="h-3.5 w-3.5 text-sky-500" />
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
