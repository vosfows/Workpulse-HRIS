import React from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getEffectiveNow, isDemoMode } from "@/lib/demo-clock";
import { getCompanyRules } from "@/lib/attendance-engine";
import { isAdminOrSuper } from "@/lib/rbac";
import { AppShell } from "@/components/layout/AppShell";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const [rules, { now, isSimulated }, pendingLeavesCount] = await Promise.all([
    getCompanyRules(),
    getEffectiveNow(),
    isAdminOrSuper(user.role)
      ? prisma.leaveRequest.count({
          where: {
            status: "PENDING",
            ...(user.role === "ADMIN"
              ? { user: { role: "EMPLOYEE" }, userId: { not: user.id } }
              : {}),
          },
        })
      : Promise.resolve(0),
  ]);

  return (
    <AppShell
      user={user}
      companyName={rules.companyName}
      brandColor={rules.brandColor}
      timezone={rules.timezone}
      demoMode={isDemoMode()}
      effectiveNowIso={now.toISOString()}
      isSimulated={isSimulated}
      pendingLeavesCount={pendingLeavesCount}
    >
      {children}
    </AppShell>
  );
}
