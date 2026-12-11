"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarHeart,
  Clock3,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { DEMO_ACCOUNTS } from "@/lib/constants";
import { getInitials } from "@/lib/avatar-utils";

export default function LoginPage() {
  const router = useRouter();
  const [companyName, setCompanyName] = useState("WorkPulse HRIS");
  const [brandColor, setBrandColor] = useState("#4F46E5");
  const [demoMode, setDemoMode] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [demoLoadingEmail, setDemoLoadingEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((data) => {
        if (data.companyName) setCompanyName(data.companyName);
        if (data.brandColor) setBrandColor(data.brandColor);
        if (typeof data.demoMode === "boolean") setDemoMode(data.demoMode);
      })
      .catch(() => {});
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Sign in failed");
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoLogin(demoEmail: string) {
    setError(null);
    setDemoLoadingEmail(demoEmail);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ demoEmail }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Demo login failed");
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo login failed");
    } finally {
      setDemoLoadingEmail(null);
    }
  }

  const companyMark = getInitials(companyName);

  return (
    <div
      className="min-h-screen pastel-canvas flex items-center justify-center px-4 py-8 sm:px-6 lg:px-8"
      style={{ ["--brand-color" as string]: brandColor }}
    >
      <div className="w-full max-w-5xl grid gap-6 lg:grid-cols-12 items-center animate-page-enter">
        {/* Left Editorial Pastel Showcase Panel */}
        <div className="hidden lg:flex lg:col-span-7 flex-col justify-between relative overflow-hidden rounded-[2rem] border border-indigo-100/90 bg-gradient-to-br from-indigo-50/90 via-white/95 to-emerald-50/80 p-8 shadow-[0_20px_50px_-24px_rgba(79,70,229,0.22)] animate-card-rise">
          <div className="pointer-events-none absolute -left-16 -top-16 h-48 w-48 rounded-full bg-indigo-200/45 blur-3xl animate-float-slow" />
          <div className="pointer-events-none absolute -right-12 -bottom-16 h-52 w-52 rounded-full bg-orange-200/40 blur-3xl animate-float-slow" />

          <div className="relative flex items-center gap-3">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-2xl text-sm font-bold text-white shadow-[0_6px_16px_-4px_rgba(79,70,229,0.5)]"
              style={{ backgroundColor: brandColor }}
            >
              {companyMark}
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">{companyName}</p>
              <p className="text-[11px] font-medium text-indigo-600/85">
                Modern Company HRIS
              </p>
            </div>
          </div>

          <div className="relative my-6 overflow-hidden rounded-3xl border border-white/90 bg-white/80 p-2 shadow-sm">
            <img
              src="/images/login-hero.jpg"
              alt="Team collaborating around schedules and attendance"
              className="w-full aspect-[4/3] object-cover rounded-2xl"
            />
          </div>

          <div className="relative space-y-4">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-slate-900">
                Everything your team needs, calmly in sync.
              </h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Clock in effortlessly, track schedules & Philippine holidays, submit HR
                requests, and download crisp payslips in seconds.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100/80 px-3 py-1.5 text-[11px] font-semibold text-indigo-800 ring-1 ring-inset ring-indigo-200/70">
                <Clock3 className="h-3.5 w-3.5 text-indigo-600" />
                Instant Clock-In & Undertime
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100/80 px-3 py-1.5 text-[11px] font-semibold text-rose-800 ring-1 ring-inset ring-rose-200/70">
                <CalendarHeart className="h-3.5 w-3.5 text-rose-600" />
                PH Holiday Double Pay
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100/80 px-3 py-1.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200/70">
                <ReceiptText className="h-3.5 w-3.5 text-emerald-600" />
                Attendance-Linked Payslips
              </span>
            </div>
          </div>
        </div>

        {/* Right Sign-In Column */}
        <div className="lg:col-span-5 w-full max-w-md mx-auto space-y-5 animate-card-rise stagger-1">
          <div className="text-center lg:text-left">
            <div className="lg:hidden mb-4 flex justify-center">
              <div
                className="flex h-12 w-12 items-center justify-center rounded-2xl text-base font-bold text-white shadow-md"
                style={{ backgroundColor: brandColor }}
              >
                {companyMark}
              </div>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-950">
              Welcome to {companyName}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Sign in to clock in, check your schedule, and view updates
            </p>
          </div>

          <div className="rounded-3xl border border-indigo-100/80 bg-white/95 p-6 sm:p-7 shadow-[0_14px_34px_-16px_rgba(15,23,42,0.12)] backdrop-blur-md">
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 animate-card-rise">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Work Email
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-[var(--brand-color)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-color)]/15"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-[var(--brand-color)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-color)]/15"
                />
              </div>

              <Button type="submit" size="lg" loading={loading} className="w-full">
                Sign In
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </div>

          {demoMode && (
            <div className="rounded-3xl border border-indigo-100/80 bg-white/85 p-5 shadow-xs backdrop-blur-md animate-card-rise stagger-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 mb-3">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-100 text-amber-600">
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
                One-Click Demo Accounts
                <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                  Pass: Password123!
                </span>
              </div>
              <div className="space-y-2">
                {DEMO_ACCOUNTS.map((acc) => {
                  const Icon =
                    acc.role === "SUPER_ADMIN"
                      ? ShieldCheck
                      : acc.role === "ADMIN"
                        ? Users
                        : UserCheck;
                  const accent =
                    acc.role === "SUPER_ADMIN"
                      ? {
                          icon: "bg-indigo-100 text-indigo-700",
                          hover: "hover:border-indigo-200 hover:bg-indigo-50/40",
                          cta: "text-indigo-600",
                        }
                      : acc.role === "ADMIN"
                        ? {
                            icon: "bg-sky-100 text-sky-700",
                            hover: "hover:border-sky-200 hover:bg-sky-50/40",
                            cta: "text-sky-600",
                          }
                        : {
                            icon: "bg-emerald-100 text-emerald-700",
                            hover: "hover:border-emerald-200 hover:bg-emerald-50/40",
                            cta: "text-emerald-600",
                          };
                  const isBusy = demoLoadingEmail === acc.email;
                  return (
                    <button
                      key={acc.email}
                      type="button"
                      disabled={demoLoadingEmail !== null}
                      onClick={() => handleDemoLogin(acc.email)}
                      className={`group flex w-full items-center justify-between rounded-2xl border border-slate-200/80 bg-white/95 px-3.5 py-2.5 text-left transition-all duration-150 hover:-translate-y-[1px] hover:shadow-xs cursor-pointer disabled:opacity-60 ${accent.hover}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-105 ${accent.icon}`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {acc.label} — {acc.name}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">{acc.email}</p>
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 ${accent.cta}`}
                      >
                        {isBusy ? "Entering..." : "Enter →"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
