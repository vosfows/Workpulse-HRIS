import React from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getEffectiveNow, isDemoMode } from "@/lib/demo-clock";
import { getCompanyRules } from "@/lib/attendance-engine";
import { countReviewablePendingRequests } from "@/lib/attendance-request-service";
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

  const [rules, { now, isSimulated }, pendingCounts] = await Promise.all([
    getCompanyRules(),
    getEffectiveNow(),
    countReviewablePendingRequests(user),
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
      pendingLeavesCount={pendingCounts.totalPending}
    >
      {children}
    </AppShell>
  );
}
