import { Prisma, type PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "./db";
import { DEFAULT_COMPANY_SETTINGS, type Role } from "./constants";
import { destroyAllUserSessions, type SessionUser } from "./auth";
import { hashPassword } from "./password";
import { canManageUser } from "./rbac";
import { recordAuditLog } from "./audit";
import { ensureLeaveBalancesForYear } from "./leave-service";
import { isValidTimeZone } from "./time";
import { AppError } from "./http";

export type CreateUserInput = {
  employeeCode: string;
  name: string;
  email: string;
  password: string;
  role: Role;
  jobTitle: string;
  departmentId?: string | null;
  monthlySalary?: number;
  hireDate?: string;
};

export async function createUserAccount(
  actor: SessionUser,
  input: CreateUserInput,
  currentYear: number,
  db: PrismaClient = defaultPrisma
) {
  if (!canManageUser(actor, input.role)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to create a user with this role"
    );
  }

  const email = input.email.trim().toLowerCase();
  const employeeCode = input.employeeCode.trim().toUpperCase();
  const passwordHash = await hashPassword(input.password);

  try {
    return await db.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          employeeCode,
          name: input.name.trim(),
          email,
          passwordHash,
          role: input.role,
          jobTitle: input.jobTitle.trim() || "Team Member",
          departmentId: input.departmentId || null,
          monthlySalary: input.monthlySalary ?? 0,
          hireDate: input.hireDate ? new Date(input.hireDate) : new Date(),
          isActive: true,
        },
        include: { department: true },
      });

      await ensureLeaveBalancesForYear(created.id, currentYear, tx);

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "USER_CREATED",
          entityType: "User",
          entityId: created.id,
          summary: `Created ${created.role} account for ${created.name} (${created.employeeCode})`,
        },
        tx
      );

      return created;
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError(
        409,
        "DUPLICATE_USER",
        "A user with that email or employee code already exists"
      );
    }
    throw err;
  }
}

export type UpdateUserInput = {
  employeeCode?: string;
  name?: string;
  email?: string;
  password?: string;
  role?: Role;
  jobTitle?: string;
  departmentId?: string | null;
  monthlySalary?: number;
  hireDate?: string;
  isActive?: boolean;
};

export async function updateUserAccount(
  actor: SessionUser,
  targetUserId: string,
  input: UpdateUserInput,
  db: PrismaClient = defaultPrisma
) {
  const existing = await db.user.findUnique({ where: { id: targetUserId } });
  if (!existing) {
    throw new AppError(404, "USER_NOT_FOUND", "User not found");
  }

  const currentRole = existing.role as Role;
  const nextRole = input.role ?? currentRole;

  if (!canManageUser(actor, currentRole) || !canManageUser(actor, nextRole)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to edit this user or assign that role"
    );
  }

  // Last active Super Admin guard
  const demotingSuperAdmin = currentRole === "SUPER_ADMIN" && nextRole !== "SUPER_ADMIN";
  const deactivatingSuperAdmin =
    currentRole === "SUPER_ADMIN" && existing.isActive && input.isActive === false;
  if (demotingSuperAdmin || deactivatingSuperAdmin) {
    const activeSuperAdmins = await db.user.count({
      where: { role: "SUPER_ADMIN", isActive: true },
    });
    if (activeSuperAdmins <= 1) {
      throw new AppError(
        400,
        "LAST_SUPER_ADMIN",
        "Cannot deactivate or demote the last active Super Admin"
      );
    }
  }

  const data: Prisma.UserUpdateInput = {};
  if (input.employeeCode !== undefined) data.employeeCode = input.employeeCode.trim().toUpperCase();
  if (input.name !== undefined) data.name = input.name.trim();
  if (input.email !== undefined) data.email = input.email.trim().toLowerCase();
  if (input.role !== undefined) data.role = input.role;
  if (input.jobTitle !== undefined) data.jobTitle = input.jobTitle.trim();
  if (input.departmentId !== undefined) {
    data.department = input.departmentId
      ? { connect: { id: input.departmentId } }
      : { disconnect: true };
  }
  if (input.hireDate !== undefined) data.hireDate = new Date(input.hireDate);
  if (input.monthlySalary !== undefined) data.monthlySalary = Math.max(0, input.monthlySalary);
  if (input.isActive !== undefined) data.isActive = input.isActive;
  if (input.password && input.password.trim().length > 0) {
    data.passwordHash = await hashPassword(input.password);
  }

  try {
    const updated = await db.user.update({
      where: { id: existing.id },
      data,
      include: { department: true },
    });

    if (input.isActive === false) {
      await destroyAllUserSessions(existing.id, db);
    }

    await recordAuditLog(
      {
        actorId: actor.id,
        action:
          input.isActive === false
            ? "USER_DEACTIVATED"
            : input.role && input.role !== currentRole
              ? "USER_ROLE_CHANGED"
              : "USER_UPDATED",
        entityType: "User",
        entityId: updated.id,
        summary: `Updated account for ${updated.name} (${updated.role}, active=${updated.isActive})`,
      },
      db
    );

    return updated;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError(
        409,
        "DUPLICATE_USER",
        "A user with that email or employee code already exists"
      );
    }
    throw err;
  }
}

export async function createDepartment(
  actor: SessionUser,
  input: { name: string; description?: string | null },
  db: PrismaClient = defaultPrisma
) {
  if (actor.role !== "SUPER_ADMIN") {
    throw new AppError(403, "FORBIDDEN", "Only Super Admins can manage departments");
  }
  const name = input.name.trim();
  if (!name) {
    throw new AppError(400, "INVALID_NAME", "Department name is required");
  }
  try {
    const created = await db.department.create({
      data: { name, description: input.description?.trim() || null },
    });
    await recordAuditLog(
      {
        actorId: actor.id,
        action: "DEPARTMENT_CREATED",
        entityType: "Department",
        entityId: created.id,
        summary: `Created department "${created.name}"`,
      },
      db
    );
    return created;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError(409, "DUPLICATE_DEPARTMENT", "A department with that name already exists");
    }
    throw err;
  }
}

export async function updateDepartment(
  actor: SessionUser,
  id: string,
  input: { name?: string; description?: string | null; isActive?: boolean },
  db: PrismaClient = defaultPrisma
) {
  if (actor.role !== "SUPER_ADMIN") {
    throw new AppError(403, "FORBIDDEN", "Only Super Admins can manage departments");
  }
  const existing = await db.department.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "Department not found");
  }
  try {
    const updated = await db.department.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.description !== undefined
          ? { description: input.description?.trim() || null }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
    await recordAuditLog(
      {
        actorId: actor.id,
        action: "DEPARTMENT_UPDATED",
        entityType: "Department",
        entityId: updated.id,
        summary: `Updated department "${updated.name}" (active=${updated.isActive})`,
      },
      db
    );
    return updated;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError(409, "DUPLICATE_DEPARTMENT", "A department with that name already exists");
    }
    throw err;
  }
}

export async function createLeaveType(
  actor: SessionUser,
  input: { name: string; code: string; annualAllowance: number; isPaid: boolean },
  db: PrismaClient = defaultPrisma
) {
  if (actor.role !== "SUPER_ADMIN") {
    throw new AppError(403, "FORBIDDEN", "Only Super Admins can manage leave types");
  }
  try {
    const created = await db.leaveType.create({
      data: {
        name: input.name.trim(),
        code: input.code.trim().toUpperCase(),
        annualAllowance: input.annualAllowance,
        isPaid: input.isPaid,
      },
    });
    await recordAuditLog(
      {
        actorId: actor.id,
        action: "LEAVE_TYPE_CREATED",
        entityType: "LeaveType",
        entityId: created.id,
        summary: `Created leave type "${created.name}" (${created.code}, ${created.annualAllowance}d/yr)`,
      },
      db
    );
    return created;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError(409, "DUPLICATE_LEAVE_TYPE", "Leave type name or code already exists");
    }
    throw err;
  }
}

export async function updateLeaveType(
  actor: SessionUser,
  id: string,
  input: { name?: string; code?: string; annualAllowance?: number; isPaid?: boolean; isActive?: boolean },
  db: PrismaClient = defaultPrisma
) {
  if (actor.role !== "SUPER_ADMIN") {
    throw new AppError(403, "FORBIDDEN", "Only Super Admins can manage leave types");
  }
  const existing = await db.leaveType.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "Leave type not found");
  }

  // Intentionally does NOT overwrite existing current-year LeaveBalance rows (applies to new hires & future years)
  try {
    const updated = await db.leaveType.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.code !== undefined ? { code: input.code.trim().toUpperCase() } : {}),
        ...(input.annualAllowance !== undefined ? { annualAllowance: input.annualAllowance } : {}),
        ...(input.isPaid !== undefined ? { isPaid: input.isPaid } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
    await recordAuditLog(
      {
        actorId: actor.id,
        action: "LEAVE_TYPE_UPDATED",
        entityType: "LeaveType",
        entityId: updated.id,
        summary: `Updated leave type "${updated.name}" (${updated.annualAllowance}d/yr default for new hires & future years)`,
      },
      db
    );
    return updated;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError(409, "DUPLICATE_LEAVE_TYPE", "Leave type name or code already exists");
    }
    throw err;
  }
}

export async function updateCompanySettings(
  actor: SessionUser,
  input: {
    companyName?: string;
    brandColor?: string;
    timezone?: string;
    lateGraceMinutes?: number;
    undertimeCutoffOffsetMinutes?: number;
    defaultWorkDays?: string;
    currencyCode?: string;
    currencySymbol?: string;
    showPhHolidays?: boolean;
  },
  db: PrismaClient = defaultPrisma
) {
  if (actor.role !== "SUPER_ADMIN") {
    throw new AppError(403, "FORBIDDEN", "Only Super Admins can update company settings");
  }
  if (input.timezone !== undefined && !isValidTimeZone(input.timezone)) {
    throw new AppError(400, "INVALID_TIMEZONE", `Invalid IANA timezone: ${input.timezone}`);
  }
  if (
    input.lateGraceMinutes !== undefined &&
    (input.lateGraceMinutes < 0 || input.lateGraceMinutes > 120)
  ) {
    throw new AppError(400, "INVALID_GRACE", "Late grace period must be between 0 and 120 minutes");
  }
  if (
    input.undertimeCutoffOffsetMinutes !== undefined &&
    (input.undertimeCutoffOffsetMinutes < 0 || input.undertimeCutoffOffsetMinutes > 60)
  ) {
    throw new AppError(
      400,
      "INVALID_CUTOFF",
      "Undertime cutoff offset must be between 0 and 60 minutes"
    );
  }
  if (input.defaultWorkDays !== undefined) {
    const parsedDays = input.defaultWorkDays
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7);
    if (parsedDays.length === 0) {
      throw new AppError(400, "INVALID_WORKDAYS", "Select at least one default workday");
    }
  }

  const updated = await db.companySettings.upsert({
    where: { id: "default" },
    update: {
      ...(input.companyName !== undefined ? { companyName: input.companyName.trim() } : {}),
      ...(input.brandColor !== undefined ? { brandColor: input.brandColor } : {}),
      ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
      ...(input.lateGraceMinutes !== undefined ? { lateGraceMinutes: input.lateGraceMinutes } : {}),
      ...(input.undertimeCutoffOffsetMinutes !== undefined
        ? { undertimeCutoffOffsetMinutes: input.undertimeCutoffOffsetMinutes }
        : {}),
      ...(input.defaultWorkDays !== undefined ? { defaultWorkDays: input.defaultWorkDays } : {}),
      ...(input.currencyCode !== undefined ? { currencyCode: input.currencyCode.trim().toUpperCase() } : {}),
      ...(input.currencySymbol !== undefined ? { currencySymbol: input.currencySymbol.trim() } : {}),
      ...(input.showPhHolidays !== undefined ? { showPhHolidays: input.showPhHolidays } : {}),
    },
    create: {
      ...DEFAULT_COMPANY_SETTINGS,
      ...(input.companyName ? { companyName: input.companyName.trim() } : {}),
      ...(input.brandColor ? { brandColor: input.brandColor } : {}),
      ...(input.timezone ? { timezone: input.timezone } : {}),
      ...(input.lateGraceMinutes !== undefined ? { lateGraceMinutes: input.lateGraceMinutes } : {}),
      ...(input.undertimeCutoffOffsetMinutes !== undefined
        ? { undertimeCutoffOffsetMinutes: input.undertimeCutoffOffsetMinutes }
        : {}),
      ...(input.defaultWorkDays ? { defaultWorkDays: input.defaultWorkDays } : {}),
      ...(input.currencyCode ? { currencyCode: input.currencyCode.trim().toUpperCase() } : {}),
      ...(input.currencySymbol ? { currencySymbol: input.currencySymbol.trim() } : {}),
      ...(input.showPhHolidays !== undefined ? { showPhHolidays: input.showPhHolidays } : {}),
    },
  });

  await recordAuditLog(
    {
      actorId: actor.id,
      action: "SETTINGS_UPDATED",
      entityType: "CompanySettings",
      entityId: "default",
      summary: `Updated company settings (${updated.companyName}, TZ=${updated.timezone}, grace=${updated.lateGraceMinutes}m, cutoffOffset=+${updated.undertimeCutoffOffsetMinutes}m)`,
    },
    db
  );

  return updated;
}
