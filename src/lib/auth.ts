import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "./db";
import type { Role } from "./constants";
import { AppError } from "./http";

export const SESSION_COOKIE = "hris_session";
const SESSION_TTL_DAYS = 7;

export type SessionUser = {
  id: string;
  employeeCode: string;
  name: string;
  email: string;
  role: Role;
  jobTitle: string;
  departmentId: string | null;
  departmentName: string | null;
  isActive: boolean;
};

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export async function createSession(
  userId: string,
  db: PrismaClient = defaultPrisma
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86_400_000);

  await db.session.create({
    data: { tokenHash, userId, expiresAt },
  });

  return { rawToken, expiresAt };
}

export async function getSessionUserByToken(
  rawToken: string | undefined,
  db: PrismaClient = defaultPrisma
): Promise<SessionUser | null> {
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);
  const session = await db.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: { department: true },
      },
    },
  });

  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now()) {
    await db.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  if (!session.user.isActive) {
    return null;
  }

  return {
    id: session.user.id,
    employeeCode: session.user.employeeCode,
    name: session.user.name,
    email: session.user.email,
    role: session.user.role as Role,
    jobTitle: session.user.jobTitle,
    departmentId: session.user.departmentId,
    departmentName: session.user.department?.name ?? null,
    isActive: session.user.isActive,
  };
}

export async function destroySessionByToken(
  rawToken: string | undefined,
  db: PrismaClient = defaultPrisma
): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  await db.session.deleteMany({ where: { tokenHash } });
}

export async function destroyAllUserSessions(
  userId: string,
  db: PrismaClient = defaultPrisma
): Promise<void> {
  await db.session.deleteMany({ where: { userId } });
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE)?.value;
  return getSessionUserByToken(rawToken);
}

export async function requireAuth(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication required");
  }
  return user;
}

export async function requireRole(allowedRoles: Role[]): Promise<SessionUser> {
  const user = await requireAuth();
  if (!allowedRoles.includes(user.role)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to perform this action"
    );
  }
  return user;
}
