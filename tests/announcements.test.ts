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
  validateAnnouncementImageUrl,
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

  it("[Review Focus #1 & #2] validates Announcement imageUrl against XSS, traversal, and oversized data URIs, and supports CRUD imageUrl + post-trim update checks", async () => {
    // Allowed values
    expect(validateAnnouncementImageUrl(null)).toBeNull();
    expect(validateAnnouncementImageUrl("")).toBeNull();
    expect(validateAnnouncementImageUrl("   ")).toBeNull();
    expect(validateAnnouncementImageUrl("/images/events/town-hall.svg")).toBe(
      "/images/events/town-hall.svg"
    );
    expect(validateAnnouncementImageUrl("/images/events/holiday-calendar.jpg")).toBe(
      "/images/events/holiday-calendar.jpg"
    );
    expect(validateAnnouncementImageUrl("https://cdn.example.com/events/hero.jpg")).toBe(
      "https://cdn.example.com/events/hero.jpg"
    );
    const validDataUri = "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=";
    expect(validateAnnouncementImageUrl(validDataUri)).toBe(validDataUri);

    // Review Focus #1: Unsafe schemes / SVG XSS / path traversal rejected with 400
    for (const bad of [
      "data:image/svg+xml;base64,PHN2Zy8+",
      "javascript:alert(1)",
      "http://insecure.example.com/banner.png",
      "/images/../secret.png",
      "/etc/passwd",
      "ftp://example.com/a.png",
    ]) {
      expect(() => validateAnnouncementImageUrl(bad)).toThrowError();
      try {
        validateAnnouncementImageUrl(bad);
      } catch (err) {
        expect(err).toMatchObject({ status: 400 });
      }
    }

    // Review Focus #2: Oversized raster data URI (> 500,000 chars) rejected with 400
    const oversized = `data:image/png;base64,${"A".repeat(500_005)}`;
    try {
      validateAnnouncementImageUrl(oversized);
      expect.unreachable("Should have rejected oversized data URI");
    } catch (err) {
      expect(err).toMatchObject({ status: 400 });
    }

    // Create with cover image, update cover image, reject whitespace-only title, and clear cover image
    const created = await createAnnouncement(
      admin,
      {
        title: "Summer Outing 2027",
        content: "Beach resort day trip with lunch and team games.",
        category: "EVENT",
        eventDate: "2027-04-18",
        location: "Batangas",
        imageUrl: "/images/events/team-wellness.svg",
      },
      db
    );
    expect(created.imageUrl).toBe("/images/events/team-wellness.svg");

    await expect(
      updateAnnouncement(admin, created.id, { title: "   " }, db)
    ).rejects.toMatchObject({ status: 400 });

    const updated = await updateAnnouncement(
      admin,
      created.id,
      { imageUrl: "https://cdn.example.com/summer.webp" },
      db
    );
    expect(updated.imageUrl).toBe("https://cdn.example.com/summer.webp");

    const cleared = await updateAnnouncement(
      admin,
      created.id,
      { imageUrl: null },
      db
    );
    expect(cleared.imageUrl).toBeNull();

    // Verify listAnnouncements returns imageUrl
    const active = await listAnnouncements({}, db);
    const found = active.find((a) => a.id === created.id);
    expect(found?.imageUrl).toBeNull();
  });
});
