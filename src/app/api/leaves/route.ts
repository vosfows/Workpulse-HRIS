import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getEffectiveNow } from "@/lib/demo-clock";
import { getCompanyRules } from "@/lib/attendance-engine";
import { canReviewLeaveFor, isAdminOrSuper } from "@/lib/rbac";
import { fileLeaveRequest, getLeaveBalancesWithPending } from "@/lib/leave-service";
import { getWorkDateInTz, WORK_DATE_REGEX } from "@/lib/time";
import type { Role } from "@/lib/constants";
import { handleApiError } from "@/lib/http";

const FileLeaveSchema = z.object({
  leaveTypeId: z.string().min(1, "Select a leave type"),
  startDate: z.string().regex(WORK_DATE_REGEX, "Invalid start date"),
  endDate: z.string().regex(WORK_DATE_REGEX, "Invalid end date"),
  reason: z.string().min(3, "Please provide a brief reason").max(500),
});

export async function GET(req: Request) {
  try {
    const actor = await requireAuth();
    const { now } = await getEffectiveNow();
    const rules = await getCompanyRules();
    const today = getWorkDateInTz(now, rules.timezone);
    const year = Number(today.slice(0, 4));

    const { searchParams } = new URL(req.url);
    const scope = searchParams.get("scope") || (isAdminOrSuper(actor.role) ? "queue" : "mine");
    const statusFilter = searchParams.get("status") || "ALL";
    const departmentId = searchParams.get("departmentId") || undefined;

    const adminView = isAdminOrSuper(actor.role);
    const effectiveScope = adminView ? scope : "mine";

    const [balances, leaveTypes, activeSuperAdminCount] = await Promise.all([
      getLeaveBalancesWithPending(actor.id, year),
      prisma.leaveType.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
      prisma.user.count({ where: { role: "SUPER_ADMIN", isActive: true } }),
    ]);

    const requests = await prisma.leaveRequest.findMany({
      where: {
        ...(effectiveScope === "mine" ? { userId: actor.id } : {}),
        ...(effectiveScope === "queue" ? { status: "PENDING" } : {}),
        ...(effectiveScope === "all" && statusFilter !== "ALL"
          ? { status: statusFilter }
          : {}),
        ...(adminView && departmentId && effectiveScope !== "mine"
          ? { user: { departmentId } }
          : {}),
      },
      include: {
        user: { include: { department: true } },
        leaveType: true,
        reviewedBy: { select: { id: true, name: true, role: true } },
      },
      orderBy: [{ createdAt: "desc" }],
      take: 200,
    });

    const formatted = requests
      .map((r) => {
        const canReview =
          r.status === "PENDING" &&
          canReviewLeaveFor(
            actor,
            { id: r.user.id, role: r.user.role as Role },
            activeSuperAdminCount
          );
        const canRevoke =
          r.status === "APPROVED" &&
          r.startDate >= today &&
          canReviewLeaveFor(
            actor,
            { id: r.user.id, role: r.user.role as Role },
            activeSuperAdminCount
          );
        const canCancel = r.status === "PENDING" && r.userId === actor.id;

        return {
          id: r.id,
          userId: r.userId,
          employeeCode: r.user.employeeCode,
          employeeName: r.user.name,
          employeeRole: r.user.role,
          departmentName: r.user.department?.name ?? "Unassigned",
          leaveTypeId: r.leaveTypeId,
          leaveTypeName: r.leaveType.name,
          leaveTypeCode: r.leaveType.code,
          startDate: r.startDate,
          endDate: r.endDate,
          daysCount: r.daysCount,
          reason: r.reason,
          status: r.status,
          reviewedByName: r.reviewedBy?.name ?? null,
          reviewedAt: r.reviewedAt?.toISOString() ?? null,
          reviewNote: r.reviewNote,
          createdAt: r.createdAt.toISOString(),
          canReview,
          canRevoke,
          canCancel,
        };
      })
      .filter((r) => (effectiveScope === "queue" ? r.canReview : true));

    const pendingQueueCount = adminView
      ? (
          await prisma.leaveRequest.findMany({
            where: { status: "PENDING" },
            include: { user: { select: { id: true, role: true } } },
          })
        ).filter((r) =>
          canReviewLeaveFor(
            actor,
            { id: r.user.id, role: r.user.role as Role },
            activeSuperAdminCount
          )
        ).length
      : 0;

    return NextResponse.json({
      year,
      todayWorkDate: today,
      balances,
      leaveTypes,
      requests: formatted,
      pendingQueueCount,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const actor = await requireAuth();
    const parsed = FileLeaveSchema.parse(await req.json());
    const request = await fileLeaveRequest(actor, parsed);
    return NextResponse.json({ request }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
