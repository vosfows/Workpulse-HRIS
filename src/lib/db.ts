import path from "node:path";
import { PrismaClient } from "@prisma/client";

function resolveDatabaseUrl(rawUrl?: string): string {
  const url = rawUrl ?? process.env.DATABASE_URL ?? "file:./dev.db";
  if (!url.startsWith("file:")) {
    return url;
  }
  const filePart = url.slice("file:".length);
  if (path.isAbsolute(filePart)) {
    return url;
  }
  // Prisma resolves relative SQLite paths from prisma/ directory
  const resolved = path.resolve(process.cwd(), "prisma", filePart);
  return `file:${resolved.replace(/\\/g, "/")}`;
}

export function createPrismaClient(databaseUrl?: string): PrismaClient {
  return new PrismaClient({
    datasources: {
      db: {
        url: resolveDatabaseUrl(databaseUrl),
      },
    },
  });
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma: PrismaClient =
  globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
