"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  Settings,
  Users,
  X,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { getInitials } from "@/lib/avatar-utils";
import { DemoClockBar } from "./DemoClockBar";
import { ChangePasswordModal } from "./ChangePasswordModal";
import { PageTransition } from "./PageTransition";

interface AppShellProps {
  user: SessionUser;
  companyName: string;
  brandColor: string;
  timezone: string;
  demoMode: boolean;
  effectiveNowIso: string;
  isSimulated: boolean;
  pendingLeavesCount: number;
  children: React.ReactNode;
}

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  iconBg: string;
  activeBg: string;
};

export function AppShell({
  user,
  companyName,
  brandColor,
  timezone,
  demoMode,
  effectiveNowIso,
  isSimulated,
  pendingLeavesCount,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);

  useEffect(() => {
    document.documentElement.style.setProperty("--brand-color", brandColor);
  }, [brandColor]);

  const navItems: NavItem[] = [
    {
      href: "/dashboard",
      label: "Dashboard",
      icon: LayoutDashboard,
      iconBg: "bg-indigo-100/80 text-indigo-600",
      activeBg: "bg-indigo-50/90 text-indigo-950 ring-1 ring-indigo-200/70",
    },
    {
      href: "/schedules",
      label: user.role === "EMPLOYEE" ? "My Schedule" : "Schedules",
      icon: CalendarDays,
      iconBg: "bg-sky-100/80 text-sky-600",
      activeBg: "bg-sky-50/90 text-sky-950 ring-1 ring-sky-200/70",
    },
    {
      href: "/attendance",
      label: "Attendance",
      icon: ClipboardList,
      iconBg: "bg-emerald-100/80 text-emerald-700",
      activeBg: "bg-emerald-50/90 text-emerald-950 ring-1 ring-emerald-200/70",
    },
    {
      href: "/requests",
      label: user.role === "EMPLOYEE" ? "My Requests" : "Requests",
      icon: ClipboardCheck,
      badge:
        user.role !== "EMPLOYEE" && pendingLeavesCount > 0
          ? pendingLeavesCount
          : undefined,
      iconBg: "bg-orange-100/85 text-orange-700",
      activeBg: "bg-orange-50/90 text-orange-950 ring-1 ring-orange-200/75",
    },
    {
      href: "/payslips",
      label: "Payslips",
      icon: ReceiptText,
      iconBg: "bg-violet-100/80 text-violet-700",
      activeBg: "bg-violet-50/90 text-violet-950 ring-1 ring-violet-200/70",
    },
    ...(user.role !== "EMPLOYEE"
      ? [
          {
            href: "/people",
            label: user.role === "SUPER_ADMIN" ? "People" : "Employees",
            icon: Users,
            iconBg: "bg-rose-100/80 text-rose-600",
            activeBg: "bg-rose-50/90 text-rose-950 ring-1 ring-rose-200/70",
          },
        ]
      : []),
    ...(user.role === "SUPER_ADMIN"
      ? [
          {
            href: "/settings",
            label: "Settings",
            icon: Settings,
            iconBg: "bg-teal-100/80 text-teal-700",
            activeBg: "bg-teal-50/90 text-teal-950 ring-1 ring-teal-200/70",
          },
        ]
      : []),
  ];

  const activeNav = navItems.find((item) => pathname.startsWith(item.href));
  const ActiveIcon = activeNav?.icon ?? LayoutDashboard;
  const initials = getInitials(user.name);
  const companyMark = getInitials(companyName);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white/85 backdrop-blur-xl border-r border-indigo-100/80">
      <div className="flex h-16 items-center gap-3 px-5 border-b border-indigo-100/60 bg-gradient-to-r from-indigo-50/50 via-white/80 to-orange-50/30">
        <div
          className="flex h-9.5 w-9.5 items-center justify-center rounded-2xl text-sm font-bold text-white shadow-[0_6px_14px_-4px_rgba(79,70,229,0.5)] transition-transform duration-200 hover:scale-105"
          style={{ backgroundColor: brandColor }}
        >
          {companyMark}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold tracking-tight text-slate-900">
            {companyName}
          </p>
          <p className="text-[11px] font-medium text-indigo-500/80">HRIS Workspace</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1.5 p-3 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`group flex items-center justify-between rounded-2xl px-3 py-2 text-sm font-medium transition-all duration-150 ${
                isActive
                  ? `${item.activeBg} shadow-2xs`
                  : "text-slate-600 hover:bg-white/90 hover:text-slate-900 hover:shadow-2xs"
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span
                  className={`flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-105 ${
                    isActive
                      ? item.iconBg
                      : "bg-slate-100/80 text-slate-400 group-hover:bg-indigo-50/80 group-hover:text-indigo-600"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span className="rounded-full bg-gradient-to-r from-amber-100 to-orange-100 px-2 py-0.5 text-[11px] font-bold text-orange-800 ring-1 ring-orange-200/80 tabular-nums">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-indigo-100/60 p-3">
        <div className="rounded-2xl border border-indigo-100/70 bg-gradient-to-br from-indigo-50/50 via-white to-emerald-50/40 p-3 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-9.5 w-9.5 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ring-2 ring-white shadow-xs"
              style={{ backgroundColor: brandColor }}
            >
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-slate-900">{user.name}</p>
              <p className="truncate text-[11px] text-slate-500">{user.jobTitle}</p>
            </div>
          </div>
          <div className="mt-2.5 flex items-center justify-between">
            <StatusBadge status={user.role} />
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPwOpen(true)}
                title="Change password"
                className="rounded-xl p-1.5 text-slate-400 transition hover:bg-white hover:text-indigo-600 hover:shadow-2xs cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className="rounded-xl p-1.5 text-slate-400 transition hover:bg-white hover:text-rose-600 hover:shadow-2xs cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="min-h-screen flex pastel-canvas"
      style={{ ["--brand-color" as string]: brandColor }}
    >
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden no-print">
          <div
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-xs animate-modal-backdrop"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[80vw] h-full animate-modal-panel">
            {sidebarContent}
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 z-20 rounded-xl p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-slate-800 cursor-pointer transition"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-indigo-100/70 bg-white/75 px-4 sm:px-6 lg:px-8 backdrop-blur-xl no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-xl p-2 text-slate-500 hover:bg-indigo-50/80 hover:text-indigo-700 lg:hidden cursor-pointer transition"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2.5">
              <span
                className={`hidden sm:flex h-8 w-8 items-center justify-center rounded-xl ${
                  activeNav?.iconBg ?? "bg-indigo-100/80 text-indigo-600"
                }`}
              >
                <ActiveIcon className="h-4 w-4" />
              </span>
              <h1 className="text-base font-bold tracking-tight text-slate-900">
                {activeNav?.label ?? "Workspace"}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {demoMode && (
              <DemoClockBar
                initialNowIso={effectiveNowIso}
                initialSimulated={isSimulated}
                timezone={timezone}
              />
            )}
            <span className="hidden sm:inline-flex items-center rounded-full bg-indigo-50/80 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-100 tabular-nums">
              {user.employeeCode}
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          <PageTransition>{children}</PageTransition>
        </main>
      </div>

      <ChangePasswordModal open={pwOpen} onClose={() => setPwOpen(false)} />
    </div>
  );
}
