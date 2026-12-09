"use client";

import React, { useState } from "react";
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
import { DemoClockBar } from "./DemoClockBar";
import { ChangePasswordModal } from "./ChangePasswordModal";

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

  const navItems: NavItem[] = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    {
      href: "/schedules",
      label: user.role === "EMPLOYEE" ? "My Schedule" : "Schedules",
      icon: CalendarDays,
    },
    { href: "/attendance", label: "Attendance", icon: ClipboardList },
    {
      href: "/requests",
      label: user.role === "EMPLOYEE" ? "My Requests" : "Requests",
      icon: ClipboardCheck,
      badge:
        user.role !== "EMPLOYEE" && pendingLeavesCount > 0
          ? pendingLeavesCount
          : undefined,
    },
    { href: "/payslips", label: "Payslips", icon: ReceiptText },
    ...(user.role !== "EMPLOYEE"
      ? [
          {
            href: "/people",
            label: user.role === "SUPER_ADMIN" ? "People" : "Employees",
            icon: Users,
          },
        ]
      : []),
    ...(user.role === "SUPER_ADMIN"
      ? [{ href: "/settings", label: "Settings", icon: Settings }]
      : []),
  ];

  const activeNav = navItems.find((item) => pathname.startsWith(item.href));
  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const companyMark = companyName
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200/80">
      <div className="flex h-16 items-center gap-3 px-5 border-b border-slate-100">
        <div
          className="flex h-9 w-9 items-center justify-center rounded-xl text-sm font-bold text-white shadow-xs"
          style={{ backgroundColor: brandColor }}
        >
          {companyMark}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-900">{companyName}</p>
          <p className="text-[11px] text-slate-400">HRIS Workspace</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 p-3">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                isActive
                  ? "bg-slate-100/90 text-slate-950"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
              style={
                isActive
                  ? {
                      boxShadow: `inset 3px 0 0 0 ${brandColor}`,
                    }
                  : undefined
              }
            >
              <span className="flex items-center gap-3">
                <Icon
                  className={`h-4 w-4 ${isActive ? "text-slate-900" : "text-slate-400"}`}
                />
                {item.label}
              </span>
              {item.badge !== undefined && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 tabular-nums">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-slate-100 p-3">
        <div className="rounded-xl bg-slate-50 p-3">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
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
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-rose-600 cursor-pointer"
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
      className="min-h-screen flex bg-slate-50"
      style={{ ["--brand-color" as string]: brandColor }}
    >
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[80vw] h-full">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/90 px-4 sm:px-6 lg:px-8 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-base font-semibold text-slate-900">
              {activeNav?.label ?? "Workspace"}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            {demoMode && (
              <DemoClockBar
                initialNowIso={effectiveNowIso}
                initialSimulated={isSimulated}
                timezone={timezone}
              />
            )}
            <span className="hidden sm:inline-block text-xs text-slate-400">
              {user.employeeCode}
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>

      <ChangePasswordModal open={pwOpen} onClose={() => setPwOpen(false)} />
    </div>
  );
}
