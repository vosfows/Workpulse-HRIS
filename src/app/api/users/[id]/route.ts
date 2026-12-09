import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { RoleSchema, type Role } from "@/lib/constants";
import { canAdjustLeaveBalanceFor, canManageUser, isAdminOrSuper } from "@/lib/rbac";
import { getEffectiveNow } from "@/lib/demo-clock";
import { getCompanyRules } from "@/lib/attendance-engine";
import { getLeaveBalancesWithPending } from "@/lib/leave-service";
import { updateUserAccount } from "@/lib/admin-service";
import { getWorkDateInTz } from "@/lib/time";
import { AppError, handleApiError } from "@/lib/http";

const UpdateUserSchema = z.object({
  employeeCode: z.string().min(2).max(24).optional(),
  name: z.string().min(2).max(100).optional(),
  email: z.string().email().optional(),
  password: z.string().min(8).max(128).optional().or(z.literal("")),
  role: RoleSchema.optional(),
  jobTitle: z.string().min(1).max(100).optional(),
  departmentId: z.string().nullable().optional(),
  monthlySalary: z.number().min(0).max(10_000_000).optional(),
  hireDate: z.string().optional(),
  isActive: z.boolean().optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    if (!isAdminOrSuper(actor.role) && actor.id !== id) {
      throw new AppError(403, "FORBIDDEN", "You can only view your own profile");
    }

    const user = await prisma.user.findUnique({
      where: { id },
      include: { department: true },
    });
    if (!user) {
      throw new AppError(404, "USER_NOT_FOUND", "User not found");
    }

    const { now } = await getEffectiveNow();
    const rules = await getCompanyRules();
    const year = Number(getWorkDateInTz(now, rules.timezone).slice(0, 4));

    const [balances, recentAttendance, recentLeaves] = await Promise.all([
      getLeaveBalancesWithPending(user.id, year),
      prisma.attendanceRecord.findMany({
        where: { userId: user.id },
        orderBy: { workDate: "desc" },
        take: 8,
      }),
      prisma.leaveRequest.findMany({
        where: { userId: user.id },
        include: { leaveType: true },
        orderBy: { createdAt: "desc" },
        take: 8,
      }),
    ]);

    return NextResponse.json({
      user: {
        id: user.id,
        employeeCode: user.employeeCode,
        name: user.name,
        email: user.email,
        role: user.role as Role,
        jobTitle: user.jobTitle,
        departmentId: user.departmentId,
        departmentName: user.department?.name ?? "Unassigned",
        monthlySalary:
          canManageUser(actor, user.role as Role) || actor.id === user.id
            ? user.monthlySalary
            : null,
        hireDate: user.hireDate.toISOString(),
        isActive: user.isActive,
        canEdit: canManageUser(actor, user.role as Role),
        canAdjustBalances: canAdjustLeaveBalanceFor(actor, {
          id: user.id,
          role: user.role as Role,
        }),
      },
      year,
      balances,
      recentAttendance,
      recentLeaves: recentLeaves.map((l) => ({
        id: l.id,
        leaveTypeName: l.leaveType.name,
        startDate: l.startDate,
        endDate: l.endDate,
        daysCount: l.daysCount,
        status: l.status,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const parsed = UpdateUserSchema.parse(await req.json());
    const updated = await updateUserAccount(actor, id, parsed);
    return NextResponse.json({
      user: {
        id: updated.id,
        employeeCode: updated.employeeCode,
        name: updated.name,
        email: updated.email,
        role: updated.role,
        jobTitle: updated.jobTitle,
        departmentId: updated.departmentId,
        departmentName: updated.department?.name ?? "Unassigned",
        monthlySalary: updated.monthlySalary,
        hireDate: updated.hireDate.toISOString(),
        isActive: updated.isActive,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
