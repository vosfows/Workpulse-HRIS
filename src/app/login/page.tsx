"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ShieldCheck, Sparkles, UserCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { DEMO_ACCOUNTS } from "@/lib/constants";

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

  const companyMark = companyName
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center bg-slate-50 px-4 py-10"
      style={{ ["--brand-color" as string]: brandColor }}
    >
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div
            className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl text-base font-bold text-white shadow-md"
            style={{ backgroundColor: brandColor }}
          >
            {companyMark}
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-950">
            {companyName}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Sign in to clock in, check your schedule, and manage leaves
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-sm">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Work Email
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[var(--brand-color)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-color)]/15"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[var(--brand-color)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-color)]/15"
              />
            </div>

            <Button type="submit" size="lg" loading={loading} className="w-full">
              Sign In
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        </div>

        {demoMode && (
          <div className="rounded-3xl border border-slate-200/80 bg-white/80 p-5 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 mb-3">
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              One-Click Demo Accounts
              <span className="ml-auto text-[11px] font-normal text-slate-400">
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
                const isBusy = demoLoadingEmail === acc.email;
                return (
                  <button
                    key={acc.email}
                    type="button"
                    disabled={demoLoadingEmail !== null}
                    onClick={() => handleDemoLogin(acc.email)}
                    className="flex w-full items-center justify-between rounded-2xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-left transition hover:border-slate-300 hover:bg-slate-50 cursor-pointer disabled:opacity-60"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          {acc.label} — {acc.name}
                        </p>
                        <p className="text-[11px] text-slate-500">{acc.email}</p>
                      </div>
                    </div>
                    <span className="text-xs font-medium text-indigo-600">
                      {isBusy ? "Signing in..." : "Enter →"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
