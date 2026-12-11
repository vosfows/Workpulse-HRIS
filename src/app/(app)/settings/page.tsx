"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, CalendarOff, Info, Plus, Save, Settings, ShieldCheck } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { PageBanner } from "@/components/ui/PageBanner";
import { useToast } from "@/components/ui/ToastProvider";
import { authFetch } from "@/lib/client-utils";

const COMMON_TIMEZONES = [
  "Asia/Manila",
  "Asia/Singapore",
  "Asia/Tokyo",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Australia/Sydney",
  "UTC",
];

const WEEKDAYS = [
  { id: 1, label: "Mon" },
  { id: 2, label: "Tue" },
  { id: 3, label: "Wed" },
  { id: 4, label: "Thu" },
  { id: 5, label: "Fri" },
  { id: 6, label: "Sat" },
  { id: 7, label: "Sun" },
];

type SettingsTab = "company" | "departments" | "leaves" | "audit";

export default function SettingsPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [tab, setTab] = useState<SettingsTab>("company");
  const [authorized, setAuthorized] = useState(false);

  // Company rules state
  const [companyName, setCompanyName] = useState("");
  const [brandColor, setBrandColor] = useState("#4F46E5");
  const [timezone, setTimezone] = useState("Asia/Manila");
  const [lateGraceMinutes, setLateGraceMinutes] = useState(0);
  const [undertimeCutoffOffsetMinutes, setUndertimeCutoffOffsetMinutes] = useState(0);
  const [workDays, setWorkDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [currencyCode, setCurrencyCode] = useState("PHP");
  const [currencySymbol, setCurrencySymbol] = useState("₱");
  const [showPhHolidays, setShowPhHolidays] = useState(true);
  const [envForceDisablePh, setEnvForceDisablePh] = useState(false);
  const [savingCompany, setSavingCompany] = useState(false);

  // Departments state
  const [departments, setDepartments] = useState<
    Array<{
      id: string;
      name: string;
      description: string | null;
      isActive: boolean;
      activeMemberCount: number;
    }>
  >([]);
  const [newDeptName, setNewDeptName] = useState("");
  const [newDeptDesc, setNewDeptDesc] = useState("");

  // Leave Types state
  const [leaveTypes, setLeaveTypes] = useState<
    Array<{
      id: string;
      name: string;
      code: string;
      annualAllowance: number;
      isPaid: boolean;
      isActive: boolean;
    }>
  >([]);
  const [newLtName, setNewLtName] = useState("");
  const [newLtCode, setNewLtCode] = useState("");
  const [newLtAllowance, setNewLtAllowance] = useState("5");
  const [newLtPaid, setNewLtPaid] = useState(true);

  // Audit logs state
  const [auditLogs, setAuditLogs] = useState<
    Array<{
      id: string;
      action: string;
      entityType: string;
      summary: string;
      createdAt: string;
      actorName: string;
      actorRole: string;
    }>
  >([]);

  const loadAll = useCallback(async () => {
    const meRes = await authFetch("/api/auth/me", { cache: "no-store" });
    if (!meRes.ok) return;
    const mj = await meRes.json();
    if (mj.user.role !== "SUPER_ADMIN") {
      router.replace("/dashboard");
      return;
    }
    setAuthorized(true);

    const [setRes, deptRes, ltRes, auditRes] = await Promise.all([
      authFetch("/api/settings", { cache: "no-store" }),
      authFetch("/api/departments?includeInactive=true", { cache: "no-store" }),
      authFetch("/api/leave-types?includeInactive=true", { cache: "no-store" }),
      authFetch("/api/audit-logs?pageSize=40", { cache: "no-store" }),
    ]);

    if (setRes.ok) {
      const sj = await setRes.json();
      if (sj.settings) {
        setCompanyName(sj.settings.companyName);
        setBrandColor(sj.settings.brandColor);
        setTimezone(sj.settings.timezone);
        setLateGraceMinutes(sj.settings.lateGraceMinutes);
        setUndertimeCutoffOffsetMinutes(sj.settings.undertimeCutoffOffsetMinutes);
        setCurrencyCode(sj.settings.currencyCode ?? "PHP");
        setCurrencySymbol(sj.settings.currencySymbol ?? "₱");
        setShowPhHolidays(sj.settings.showPhHolidays ?? true);
        setWorkDays(
          String(sj.settings.defaultWorkDays)
            .split(",")
            .map(Number)
            .filter((n) => n >= 1 && n <= 7)
        );
      }
      setEnvForceDisablePh(Boolean(sj.envForceDisablePhHolidays));
    }
    if (deptRes.ok) setDepartments((await deptRes.json()).departments);
    if (ltRes.ok) setLeaveTypes((await ltRes.json()).leaveTypes);
    if (auditRes.ok) setAuditLogs((await auditRes.json()).logs);
  }, [router]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  if (!authorized) {
    return (
      <div className="h-64 animate-pulse rounded-2xl bg-white border border-slate-200" />
    );
  }

  async function handleSaveCompany(e: React.FormEvent) {
    e.preventDefault();
    setSavingCompany(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName,
          brandColor,
          timezone,
          lateGraceMinutes: Number(lateGraceMinutes),
          undertimeCutoffOffsetMinutes: Number(undertimeCutoffOffsetMinutes),
          defaultWorkDays: workDays.sort().join(","),
          currencyCode,
          currencySymbol,
          showPhHolidays,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update settings");
      toast("Company settings saved");
      router.refresh();
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Save failed", "error");
    } finally {
      setSavingCompany(false);
    }
  }

  async function handleAddDepartment(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newDeptName, description: newDeptDesc || null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add department");
      setNewDeptName("");
      setNewDeptDesc("");
      toast("Department created");
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed", "error");
    }
  }

  async function toggleDepartment(id: string, isActive: boolean) {
    const res = await fetch(`/api/departments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !isActive }),
    });
    if (res.ok) {
      toast(isActive ? "Department archived" : "Department restored");
      await loadAll();
    }
  }

  async function handleAddLeaveType(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/leave-types", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newLtName,
          code: newLtCode.toUpperCase(),
          annualAllowance: Number(newLtAllowance),
          isPaid: newLtPaid,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create leave type");
      setNewLtName("");
      setNewLtCode("");
      setNewLtAllowance("5");
      toast("Leave type added");
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed", "error");
    }
  }

  async function updateLeaveTypeAllowance(id: string, annualAllowance: number) {
    const res = await fetch(`/api/leave-types/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ annualAllowance }),
    });
    if (res.ok) {
      toast("Updated default allowance for new hires & future years");
      await loadAll();
    }
  }

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "company", label: "Company & Rules", icon: Building2 },
    { id: "departments", label: "Departments", icon: Building2 },
    { id: "leaves", label: "Leave Types", icon: CalendarOff },
    { id: "audit", label: "Audit Log", icon: ShieldCheck },
  ];

  return (
    <div className="space-y-6">
      <PageBanner
        tone="lavender"
        icon={<Settings className="h-5 w-5" />}
        title="Workspace Settings"
        subtitle="Configure white-label branding, attendance grace periods, currency, PH holidays, departments, leave policies, and audit logs."
      />

      <div className="inline-flex flex-wrap gap-1.5 rounded-2xl border border-indigo-100/80 bg-white/90 p-1.5 shadow-2xs backdrop-blur-sm">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
                active
                  ? "bg-[var(--brand-color)] text-white shadow-[0_6px_14px_-6px_rgba(79,70,229,0.65)]"
                  : "text-slate-600 hover:bg-indigo-50/70 hover:text-indigo-900"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Company & Attendance Rules */}
      {tab === "company" && (
        <Card>
          <CardHeader
            title="Company Branding & Attendance Policy"
            subtitle="Customize white-label appearance, timezone, tardiness grace period, and undertime cutoff."
          />
          <form onSubmit={handleSaveCompany} className="p-6 space-y-5 max-w-2xl">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Company Name
                </label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Brand Accent Color
                </label>
                <div className="flex items-center gap-2.5">
                  <input
                    type="color"
                    value={brandColor}
                    onChange={(e) => setBrandColor(e.target.value)}
                    className="h-9.5 w-12 rounded-lg border border-slate-200 cursor-pointer"
                  />
                  <input
                    type="text"
                    value={brandColor}
                    onChange={(e) => setBrandColor(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Company Timezone (IANA)
              </label>
              <Select
                value={
                  COMMON_TIMEZONES.includes(timezone) ? timezone : COMMON_TIMEZONES[0]
                }
                onChange={setTimezone}
                className="w-full"
                options={COMMON_TIMEZONES.map((tz) => ({ value: tz, label: tz }))}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Payroll Currency
                </label>
                <Select
                  value={currencyCode}
                  onChange={(code) => {
                    setCurrencyCode(code);
                    const map: Record<string, string> = {
                      PHP: "₱",
                      USD: "$",
                      SGD: "S$",
                      EUR: "€",
                      GBP: "£",
                      AUD: "A$",
                    };
                    setCurrencySymbol(map[code] ?? code);
                  }}
                  className="w-full"
                  options={[
                    { value: "PHP", label: "PHP (₱) — Philippine Peso", description: "Auto-estimates SSS, PhilHealth, Pag-IBIG & TRAIN tax" },
                    { value: "USD", label: "USD ($) — US Dollar", description: "Generic payslip with zeroed PH statutory defaults" },
                    { value: "SGD", label: "SGD (S$) — Singapore Dollar" },
                    { value: "EUR", label: "EUR (€) — Euro" },
                    { value: "GBP", label: "GBP (£) — British Pound" },
                    { value: "AUD", label: "AUD (A$) — Australian Dollar" },
                  ]}
                />
              </div>

              <div className="flex flex-col justify-end">
                <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 px-3.5 py-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={envForceDisablePh}
                    checked={envForceDisablePh ? false : showPhHolidays}
                    onChange={(e) => setShowPhHolidays(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300"
                  />
                  <div>
                    <p className="text-xs font-semibold text-slate-800">
                      Show Philippine Holidays
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {envForceDisablePh
                        ? "Disabled via SHOW_PH_HOLIDAYS=false in .env"
                        : "Regular (2x Pay) & Special (+30%) on calendar & payslips"}
                    </p>
                  </div>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Late Grace Period (minutes)
                </label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={lateGraceMinutes}
                  onChange={(e) => setLateGraceMinutes(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm tabular-nums"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  0 = 9:01 AM marks Late on a 9:00 AM shift.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Undertime Cutoff Offset (minutes)
                </label>
                <Select
                  value={String(undertimeCutoffOffsetMinutes)}
                  onChange={(v) => setUndertimeCutoffOffsetMinutes(Number(v))}
                  className="w-full"
                  options={[
                    { value: "0", label: "0 mins — Exact shift end (e.g., 6:00 PM)" },
                    { value: "1", label: "+1 min — Strict (before 6:01 PM warns undertime)" },
                  ]}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Default Workdays (for unplotted future leave counting)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((d) => {
                  const active = workDays.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() =>
                        setWorkDays((prev) =>
                          prev.includes(d.id)
                            ? prev.filter((x) => x !== d.id)
                            : [...prev, d.id]
                        )
                      }
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                        active
                          ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                          : "border-slate-200 text-slate-600"
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2">
              <Button type="submit" loading={savingCompany}>
                <Save className="h-4 w-4" />
                Save Company Settings
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Tab 2: Departments */}
      {tab === "departments" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader
              title="Departments"
              subtitle="Organize employees for filtering schedules, attendance, and approvals."
            />
            <div className="divide-y divide-slate-100">
              {departments.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between px-6 py-4 text-sm"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-medium text-slate-900">{d.name}</p>
                      <Badge tone={d.isActive ? "emerald" : "slate"}>
                        {d.isActive ? `${d.activeMemberCount} members` : "Archived"}
                      </Badge>
                    </div>
                    {d.description && (
                      <p className="mt-0.5 text-xs text-slate-500">{d.description}</p>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => toggleDepartment(d.id, d.isActive)}
                  >
                    {d.isActive ? "Archive" : "Restore"}
                  </Button>
                </div>
              ))}
            </div>
          </Card>

          <Card className="h-fit">
            <CardHeader title="Add Department" />
            <form onSubmit={handleAddDepartment} className="p-6 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Name
                </label>
                <input
                  type="text"
                  required
                  value={newDeptName}
                  onChange={(e) => setNewDeptName(e.target.value)}
                  placeholder="e.g., Finance"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Description (optional)
                </label>
                <input
                  type="text"
                  value={newDeptDesc}
                  onChange={(e) => setNewDeptDesc(e.target.value)}
                  placeholder="Short description..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <Button type="submit" className="w-full">
                <Plus className="h-4 w-4" />
                Create Department
              </Button>
            </form>
          </Card>
        </div>
      )}

      {/* Tab 3: Leave Types */}
      {tab === "leaves" && (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-2xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-sky-900">
            <Info className="h-4 w-4 shrink-0 text-sky-600 mt-0.5" />
            <span>
              Updating a leave type&apos;s annual allowance applies to{" "}
              <strong>new hires and future calendar years</strong>. To adjust an
              existing employee&apos;s current-year balance, open their profile under{" "}
              <strong>People</strong>.
            </span>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader title="Configured Leave Types" />
              <div className="divide-y divide-slate-100">
                {leaveTypes.map((lt) => (
                  <div
                    key={lt.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 text-sm"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge tone="indigo">{lt.code}</Badge>
                        <span className="font-medium text-slate-900">{lt.name}</span>
                        <Badge tone={lt.isPaid ? "emerald" : "slate"}>
                          {lt.isPaid ? "Paid" : "Unpaid"}
                        </Badge>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="text-xs text-slate-500">Default days/yr:</label>
                      <input
                        type="number"
                        min={0}
                        max={365}
                        defaultValue={lt.annualAllowance}
                        onBlur={(e) => {
                          const val = Number(e.target.value);
                          if (!Number.isNaN(val) && val !== lt.annualAllowance) {
                            updateLeaveTypeAllowance(lt.id, val);
                          }
                        }}
                        className="w-20 rounded-lg border border-slate-200 px-2.5 py-1 text-sm tabular-nums"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="h-fit">
              <CardHeader title="New Leave Type" />
              <form onSubmit={handleAddLeaveType} className="p-6 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Leave Name
                  </label>
                  <input
                    type="text"
                    required
                    value={newLtName}
                    onChange={(e) => setNewLtName(e.target.value)}
                    placeholder="e.g., Bereavement Leave"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Code
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={8}
                      value={newLtCode}
                      onChange={(e) => setNewLtCode(e.target.value)}
                      placeholder="BL"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Days / Year
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      required
                      value={newLtAllowance}
                      onChange={(e) => setNewLtAllowance(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newLtPaid}
                    onChange={(e) => setNewLtPaid(e.target.checked)}
                  />
                  Paid leave (enforces annual cap)
                </label>
                <Button type="submit" className="w-full">
                  <Plus className="h-4 w-4" />
                  Add Leave Type
                </Button>
              </form>
            </Card>
          </div>
        </div>
      )}

      {/* Tab 4: Audit Log */}
      {tab === "audit" && (
        <Card className="overflow-hidden">
          <CardHeader
            title="System Audit Log"
            subtitle="Immutable trail of role changes, attendance adjustments, leave approvals, and settings edits."
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-5 py-3">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-5 py-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-800 whitespace-nowrap">
                      {log.actorName}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge tone="slate">{log.action}</Badge>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{log.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
