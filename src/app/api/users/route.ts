import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { RoleSchema, type Role } from "@/lib/constants";
import { canManageUser } from "@/lib/rbac";
import { getEffectiveNow } from "@/lib/demo-clock";
import { getCompanyRules } from "@/lib/attendance-engine";
import { getWorkDateInTz } from "@/lib/time";
import { createUserAccount } from "@/lib/admin-service";
import { handleApiError } from "@/lib/http";

const CreateUserSchema = z.object({
  employeeCode: z.string().min(2, "Employee code is required").max(24),
  name: z.string().min(2, "Full name is required").max(100),
  email: z.string().email("Valid email is required"),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  role: RoleSchema.default("EMPLOYEE"),
  jobTitle: z.string().min(1, "Job title is required").max(100),
  departmentId: z.string().nullable().optional(),
  monthlySalary: z.number().min(0).max(10_000_000).optional(),
  hireDate: z.string().optional(),
});

export async function GET(req: Request) {
  try {
    const actor = await requireRole(["SUPER_ADMIN", "ADMIN"]);
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || undefined;
    const departmentId = searchParams.get("departmentId") || undefined;
    const role = searchParams.get("role") || undefined;
    const status = searchParams.get("status") || "ALL";

    const users = await prisma.user.findMany({
      where: {
        ...(departmentId ? { departmentId } : {}),
        ...(role && role !== "ALL" ? { role } : {}),
        ...(status === "ACTIVE" ? { isActive: true } : status === "INACTIVE" ? { isActive: false } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search } },
                { email: { contains: search } },
                { employeeCode: { contains: search } },
                { jobTitle: { contains: search } },
              ],
            }
          : {}),
      },
      include: { department: true },
      orderBy: [{ isActive: "desc" }, { role: "desc" }, { name: "asc" }],
    });

    return NextResponse.json({
      users: users.map((u) => ({
        id: u.id,
        employeeCode: u.employeeCode,
        name: u.name,
        email: u.email,
        role: u.role as Role,
        jobTitle: u.jobTitle,
        departmentId: u.departmentId,
        departmentName: u.department?.name ?? "Unassigned",
        monthlySalary: canManageUser(actor, u.role as Role) || u.id === actor.id ? u.monthlySalary : null,
        hireDate: u.hireDate.toISOString(),
        isActive: u.isActive,
        canEdit: canManageUser(actor, u.role as Role),
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const actor = await requireRole(["SUPER_ADMIN", "ADMIN"]);
    const parsed = CreateUserSchema.parse(await req.json());
    const { now } = await getEffectiveNow();
    const rules = await getCompanyRules();
    const year = Number(getWorkDateInTz(now, rules.timezone).slice(0, 4));

    const created = await createUserAccount(actor, parsed, year);
    return NextResponse.json(
      {
        user: {
          id: created.id,
          employeeCode: created.employeeCode,
          name: created.name,
          email: created.email,
          role: created.role,
          jobTitle: created.jobTitle,
          departmentId: created.departmentId,
          departmentName: created.department?.name ?? "Unassigned",
          monthlySalary: created.monthlySalary,
          hireDate: created.hireDate.toISOString(),
          isActive: created.isActive,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
