import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "./db";

export async function recordAuditLog(
  input: {
    actorId: string;
    action: string;
    entityType: string;
    entityId: string;
    summary: string;
    metadata?: Record<string, unknown>;
  },
  db: PrismaClient | Prisma.TransactionClient = defaultPrisma
): Promise<void> {
  await db.auditLog.create({
    data: {
      actorId: input.actorId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      summary: input.summary,
      metadata: input.metadata ? JSON.stringify(input.metadata) : null,
    },
  });
}
