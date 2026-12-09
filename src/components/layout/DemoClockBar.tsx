"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, RotateCcw, Sparkles } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";

interface DemoClockBarProps {
  initialNowIso: string;
  initialSimulated: boolean;
  timezone: string;
}

const PRESETS = [
  { label: "8:55 AM", sub: "On-time clock in", time: "08:55" },
  { label: "9:05 AM", sub: "Late / Tardiness (+5m)", time: "09:05" },
  { label: "5:30 PM", sub: "Early out (Undertime modal)", time: "17:30" },
  { label: "6:00 PM", sub: "On-time clock out", time: "18:00" },
];

export function DemoClockBar({
  initialNowIso,
  initialSimulated,
  timezone,
}: DemoClockBarProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [simulated, setSimulated] = useState(initialSimulated);
  const [currentIso, setCurrentIso] = useState(initialNowIso);
  const [customTime, setCustomTime] = useState("09:01");
  const [busy, setBusy] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSimulated(initialSimulated);
    setCurrentIso(initialNowIso);
  }, [initialNowIso, initialSimulated]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open]);

  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(currentIso));

  async function applyTime(time: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/demo/clock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ time }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update demo clock");
      setCurrentIso(data.now);
      setSimulated(true);
      setOpen(false);
      window.dispatchEvent(new Event("hris:clock-changed"));
      router.refresh();
      toast(`Demo clock set to ${time} (${timezone})`, "info");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to set demo time", "error");
    } finally {
      setBusy(false);
    }
  }

  async function resetLive() {
    setBusy(true);
    try {
      const res = await fetch("/api/demo/clock", { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reset clock");
      setCurrentIso(data.now);
      setSimulated(false);
      setOpen(false);
      window.dispatchEvent(new Event("hris:clock-changed"));
      router.refresh();
      toast("Restored live server clock", "info");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to reset clock", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative" ref={popRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
          simulated
            ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
        }`}
        title="Demo Time Simulator (available while DEMO_MODE=true)"
      >
        {simulated ? (
          <Sparkles className="h-3.5 w-3.5 text-amber-600" />
        ) : (
          <Clock className="h-3.5 w-3.5 text-slate-400" />
        )}
        <span className="tabular-nums">
          {simulated ? `Demo: ${formatted}` : "Simulate Time"}
        </span>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl z-40">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-900">Demo Clock Simulator</p>
              <p className="text-[11px] text-slate-500">
                Test Late & Undertime anytime ({timezone})
              </p>
            </div>
            {simulated && (
              <button
                type="button"
                onClick={resetLive}
                disabled={busy}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-indigo-600 hover:bg-indigo-50 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                Live
              </button>
            )}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.time}
                type="button"
                disabled={busy}
                onClick={() => applyTime(p.time)}
                className="rounded-xl border border-slate-200 px-2.5 py-2 text-left transition hover:border-indigo-300 hover:bg-indigo-50/40 cursor-pointer disabled:opacity-50"
              >
                <p className="text-xs font-semibold text-slate-900 tabular-nums">
                  {p.label}
                </p>
                <p className="text-[10px] text-slate-500 leading-tight mt-0.5">
                  {p.sub}
                </p>
              </button>
            ))}
          </div>

          <div className="mt-3 border-t border-slate-100 pt-3">
            <label className="block text-[11px] font-medium text-slate-600 mb-1.5">
              Custom time (today)
            </label>
            <div className="flex gap-2">
              <input
                type="time"
                value={customTime}
                onChange={(e) => setCustomTime(e.target.value)}
                className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={busy || !customTime}
                onClick={() => applyTime(customTime)}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
