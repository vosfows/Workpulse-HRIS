import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getEffectiveNow, isDemoMode } from "@/lib/demo-clock";
import { isAdminOrSuper } from "@/lib/rbac";
import {
  getCompanyRules,
  getMergedDtrRows,
  getTodayAttendanceState,
} from "@/lib/attendance-engine";
import { ensureLeaveBalancesForYear } from "@/lib/leave-service";
import { addDaysToWorkDate, getWorkDateInTz } from "@/lib/time";
import { handleApiError } from "@/lib/http";

export async function GET() {
  try {
    const actor = await requireAuth();
    const { now: effectiveNow, isSimulated } = await getEffectiveNow();
    const rules = await getCompanyRules();
    const todayWorkDate = getWorkDateInTz(effectiveNow, rules.timezone);
    const monthStart = `${todayWorkDate.slice(0, 7)}-01`;
    const year = Number(todayWorkDate.slice(0, 4));
    await ensureLeaveBalancesForYear(actor.id, year);

    const [todayState, monthRecords, upcomingSchedules, recentRecords, balances] =
      await Promise.all([
        getTodayAttendanceState(actor.id, effectiveNow),
        prisma.attendanceRecord.findMany({
          where: {
            userId: actor.id,
            workDate: { gte: monthStart, lte: todayWorkDate },
          },
        }),
        prisma.schedule.findMany({
          where: {
            userId: actor.id,
            workDate: { gte: todayWorkDate, lte: addDaysToWorkDate(todayWorkDate, 6) },
          },
          orderBy: { workDate: "asc" },
        }),
        prisma.attendanceRecord.findMany({
          where: { userId: actor.id },
          orderBy: { workDate: "desc" },
          take: 5,
        }),
        prisma.leaveBalance.findMany({
          where: { userId: actor.id, year, leaveType: { isActive: true, isPaid: true } },
          include: { leaveType: true },
        }),
      ]);

    const employeeSummary = {
      daysPresentThisMonth: monthRecords.length,
      lateCountThisMonth: monthRecords.filter((r) => r.isLate).length,
      undertimeCountThisMonth: monthRecords.filter((r) => r.isUndertime).length,
      totalPaidLeaveRemaining: balances.reduce(
        (acc, b) => acc + Math.max(0, b.allocatedDays - b.usedDays),
        0
      ),
      upcomingSchedules,
      recentRecords,
    };

    let teamPulse = null;
    let todayTeamRows = null;

    if (isAdminOrSuper(actor.role)) {
      const [{ rows }, pendingLeavesCount] = await Promise.all([
        getMergedDtrRows({
          actor,
          startDate: todayWorkDate,
          endDate: todayWorkDate,
          effectiveNow,
        }),
        prisma.leaveRequest.count({
          where: {
            status: "PENDING",
            ...(actor.role === "ADMIN"
              ? { user: { role: "EMPLOYEE" }, userId: { not: actor.id } }
              : {}),
          },
        }),
      ]);

      teamPulse = {
        scheduledToday: rows.length,
        clockedInOrCompleted: rows.filter(
          (r) =>
            r.displayStatus === "CLOCKED_IN" ||
            r.displayStatus === "COMPLETED" ||
            r.displayStatus === "MISSED_CLOCK_OUT"
        ).length,
        lateToday: rows.filter((r) => r.isLate).length,
        undertimeToday: rows.filter((r) => r.isUndertime).length,
        onLeaveToday: rows.filter((r) => r.displayStatus === "ON_LEAVE").length,
        pendingLeavesCount,
      };
      todayTeamRows = rows;
    }

    return NextResponse.json({
      effectiveNow: effectiveNow.toISOString(),
      isSimulated,
      demoMode: isDemoMode(),
      settings: rules,
      todayWorkDate,
      todayState,
      employeeSummary,
      teamPulse,
      todayTeamRows,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
