import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createTestDb } from "./helpers/test-db";
import { seedDatabase } from "../prisma/seed";
import type { SessionUser } from "@/lib/auth";
import {
  createAnnouncement,
  deleteAnnouncement,
  listAnnouncements,
  updateAnnouncement,
} from "@/lib/announcement-service";

describe("Task 2: Events & Announcements service and RBAC", () => {
  let db: PrismaClient;
  let cleanup: () => Promise<void>;
  let admin: SessionUser;
  let employee: SessionUser;

  beforeAll(async () => {
    const testDb = await createTestDb();
    db = testDb.prisma;
    cleanup = testDb.cleanup;
    await seedDatabase(db, new Date("2026-12-10T01:00:00.000Z"));

    const ad = await db.user.findUniqueOrThrow({ where: { email: "admin@company.com" } });
    const emp = await db.user.findUniqueOrThrow({ where: { email: "employee@company.com" } });

    admin = {
      id: ad.id,
      employeeCode: ad.employeeCode,
      name: ad.name,
      email: ad.email,
      role: "ADMIN",
      jobTitle: ad.jobTitle,
      departmentId: ad.departmentId,
      departmentName: null,
      isActive: true,
    };
    employee = {
      id: emp.id,
      employeeCode: emp.employeeCode,
      name: emp.name,
      email: emp.email,
      role: "EMPLOYEE",
      jobTitle: emp.jobTitle,
      departmentId: emp.departmentId,
      departmentName: null,
      isActive: true,
    };
  });

  afterAll(async () => {
    await cleanup();
  });

  it("enforces Admin/Super Admin write RBAC, requires eventDate for EVENTs, orders pinned first, and soft-archives cleanly", async () => {
    // Employee cannot create
    await expect(
      createAnnouncement(
        employee,
        { title: "Sneaky post", content: "Not allowed", category: "ANNOUNCEMENT" },
        db
      )
    ).rejects.toMatchObject({ status: 403 });

    // EVENT requires eventDate
    await expect(
      createAnnouncement(
        admin,
        { title: "Missing date event", content: "No date supplied", category: "EVENT" },
        db
      )
    ).rejects.toMatchObject({ status: 400 });

    // Admin creates a pinned EVENT
    const created = await createAnnouncement(
      admin,
      {
        title: "Q1 Kickoff All-Hands",
        content: "Company strategy & team lunch.",
        category: "EVENT",
        eventDate: "2027-01-12",
        location: "Main Hall",
        isPinned: true,
      },
      db
    );
    expect(created.isPinned).toBe(true);
    expect(created.eventDate).toBe("2027-01-12");

    // Ordering: pinned items come before unpinned
    const activeList = await listAnnouncements({}, db);
    const firstUnpinnedIdx = activeList.findIndex((a) => !a.isPinned);
    const lastPinnedIdx = activeList.map((a) => a.isPinned).lastIndexOf(true);
    if (firstUnpinnedIdx !== -1 && lastPinnedIdx !== -1) {
      expect(lastPinnedIdx).toBeLessThan(firstUnpinnedIdx);
    }

    // Update pin + title
    const unpinned = await updateAnnouncement(
      admin,
      created.id,
      { isPinned: false, title: "Q1 Kickoff Updated" },
      db
    );
    expect(unpinned.isPinned).toBe(false);
    expect(unpinned.title).toBe("Q1 Kickoff Updated");

    // Employee cannot delete
    await expect(deleteAnnouncement(employee, created.id, db)).rejects.toMatchObject({
      status: 403,
    });

    // Admin soft-archives item -> disappears from active list
    await deleteAnnouncement(admin, created.id, db);
    const afterList = await listAnnouncements({}, db);
    expect(afterList.some((a) => a.id === created.id)).toBe(false);
  });
});
