import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

const TEMPLATE_DB_PATH = path.join(
  os.tmpdir(),
  `hris-vitest-template-${process.pid}.db`
);
let templateReady = false;

function ensureTemplateDb() {
  if (templateReady && fs.existsSync(TEMPLATE_DB_PATH)) {
    return;
  }
  const projectRoot = path.resolve(__dirname, "../..");
  const prismaCli = path.join(projectRoot, "node_modules", "prisma", "build", "index.js");
  execFileSync(
    process.execPath,
    [prismaCli, "db", "push", "--skip-generate", "--accept-data-loss"],
    {
      cwd: projectRoot,
      env: {
        ...process.env,
        DATABASE_URL: `file:${TEMPLATE_DB_PATH.replace(/\\/g, "/")}`,
      },
      stdio: "pipe",
    }
  );
  templateReady = true;
}

export async function createTestDb(): Promise<{
  prisma: PrismaClient;
  dbPath: string;
  cleanup: () => Promise<void>;
}> {
  ensureTemplateDb();
  const dbPath = path.join(
    os.tmpdir(),
    `hris-test-${crypto.randomBytes(6).toString("hex")}.db`
  );
  fs.copyFileSync(TEMPLATE_DB_PATH, dbPath);

  const url = `file:${dbPath.replace(/\\/g, "/")}`;
  const prisma = new PrismaClient({
    datasources: { db: { url } },
  });
  await prisma.$connect();

  return {
    prisma,
    dbPath,
    cleanup: async () => {
      await prisma.$disconnect();
      for (const suffix of ["", "-journal", "-wal", "-shm"]) {
        const target = `${dbPath}${suffix}`;
        if (fs.existsSync(target)) {
          try {
            fs.unlinkSync(target);
          } catch {
            // ignore Windows file lock cleanup delay
          }
        }
      }
    },
  };
}
