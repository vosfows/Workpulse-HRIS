import type { Role } from "./constants";
import type { SessionUser } from "./auth";

export function isAdminOrSuper(role: Role): boolean {
  return role === "SUPER_ADMIN" || role === "ADMIN";
}

export function canManageUser(actor: SessionUser, targetRole: Role): boolean {
  if (actor.role === "SUPER_ADMIN") return true;
  if (actor.role === "ADMIN") return targetRole === "EMPLOYEE";
  return false;
}

export function canPlotScheduleFor(actor: SessionUser, targetRole: Role): boolean {
  if (actor.role === "SUPER_ADMIN") return true;
  if (actor.role === "ADMIN") return targetRole === "EMPLOYEE";
  return false;
}

export function canCorrectAttendanceFor(
  actor: SessionUser,
  target: { id: string; role: Role }
): boolean {
  if (actor.role === "SUPER_ADMIN") return true;
  if (actor.role === "ADMIN") {
    return target.role === "EMPLOYEE" && target.id !== actor.id;
  }
  return false;
}

export function canAdjustLeaveBalanceFor(
  actor: SessionUser,
  target: { id: string; role: Role }
): boolean {
  if (actor.role === "SUPER_ADMIN") return true;
  if (actor.role === "ADMIN") {
    return target.role === "EMPLOYEE" && target.id !== actor.id;
  }
  return false;
}

export function canReviewLeaveFor(
  actor: SessionUser,
  target: { id: string; role: Role },
  activeSuperAdminCount: number
): boolean {
  if (actor.role === "EMPLOYEE") return false;

  if (actor.role === "ADMIN") {
    return target.role === "EMPLOYEE" && target.id !== actor.id;
  }

  // SUPER_ADMIN
  if (target.id === actor.id) {
    // Allow sole Super Admin fallback with audit trail; prevent self-approval when another Super Admin exists
    return activeSuperAdminCount <= 1;
  }
  return true;
}
