import type { PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "./db";
import type { AnnouncementCategory } from "./constants";
import type { SessionUser } from "./auth";
import { isAdminOrSuper } from "./rbac";
import { recordAuditLog } from "./audit";
import { WORK_DATE_REGEX } from "./time";
import { AppError } from "./http";

export type AnnouncementDto = {
  id: string;
  title: string;
  content: string;
  category: AnnouncementCategory;
  eventDate: string | null;
  location: string | null;
  isPinned: boolean;
  isActive: boolean;
  createdById: string;
  createdByName: string;
  createdByRole: string;
  createdAt: string;
  updatedAt: string;
};

export type CreateAnnouncementInput = {
  title: string;
  content: string;
  category: AnnouncementCategory;
  eventDate?: string | null;
  location?: string | null;
  isPinned?: boolean;
};

export type UpdateAnnouncementInput = {
  title?: string;
  content?: string;
  category?: AnnouncementCategory;
  eventDate?: string | null;
  location?: string | null;
  isPinned?: boolean;
};

export async function listAnnouncements(
  options: { includeArchived?: boolean; limit?: number } = {},
  db: PrismaClient = defaultPrisma
): Promise<AnnouncementDto[]> {
  const rows = await db.announcement.findMany({
    where: options.includeArchived ? {} : { isActive: true },
    include: {
      createdBy: { select: { name: true, role: true } },
    },
    orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
    take: options.limit ?? 30,
  });

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    content: r.content,
    category: r.category as AnnouncementCategory,
    eventDate: r.eventDate,
    location: r.location,
    isPinned: r.isPinned,
    isActive: r.isActive,
    createdById: r.createdById,
    createdByName: r.createdBy.name,
    createdByRole: r.createdBy.role,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function createAnnouncement(
  actor: SessionUser,
  input: CreateAnnouncementInput,
  db: PrismaClient = defaultPrisma
) {
  if (!isAdminOrSuper(actor.role)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Only Admins and Super Admins can post announcements or events"
    );
  }
  const title = input.title.trim();
  const content = input.content.trim();
  if (title.length < 3) {
    throw new AppError(400, "INVALID_TITLE", "Title must be at least 3 characters");
  }
  if (content.length < 3) {
    throw new AppError(400, "INVALID_CONTENT", "Content must be at least 3 characters");
  }
  const eventDate = input.eventDate?.trim() || null;
  if (input.category === "EVENT" && !eventDate) {
    throw new AppError(400, "EVENT_DATE_REQUIRED", "Events require an event date");
  }
  if (eventDate && !WORK_DATE_REGEX.test(eventDate)) {
    throw new AppError(400, "INVALID_DATE", "Event date must use YYYY-MM-DD format");
  }

  return db.$transaction(async (tx) => {
    const created = await tx.announcement.create({
      data: {
        title,
        content,
        category: input.category,
        eventDate,
        location: input.location?.trim() || null,
        isPinned: input.isPinned ?? false,
        isActive: true,
        createdById: actor.id,
      },
    });
    await recordAuditLog(
      {
        actorId: actor.id,
        action: "ANNOUNCEMENT_CREATED",
        entityType: "Announcement",
        entityId: created.id,
        summary: `Posted ${created.category}: "${created.title}"`,
      },
      tx
    );
    return created;
  });
}

export async function updateAnnouncement(
  actor: SessionUser,
  id: string,
  input: UpdateAnnouncementInput,
  db: PrismaClient = defaultPrisma
) {
  if (!isAdminOrSuper(actor.role)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Only Admins and Super Admins can update announcements or events"
    );
  }
  const existing = await db.announcement.findUnique({ where: { id } });
  if (!existing || !existing.isActive) {
    throw new AppError(404, "NOT_FOUND", "Announcement not found");
  }

  const nextCategory = input.category ?? (existing.category as AnnouncementCategory);
  const nextEventDate =
    input.eventDate !== undefined ? input.eventDate?.trim() || null : existing.eventDate;
  if (nextCategory === "EVENT" && !nextEventDate) {
    throw new AppError(400, "EVENT_DATE_REQUIRED", "Events require an event date");
  }
  if (nextEventDate && !WORK_DATE_REGEX.test(nextEventDate)) {
    throw new AppError(400, "INVALID_DATE", "Event date must use YYYY-MM-DD format");
  }

  return db.$transaction(async (tx) => {
    const updated = await tx.announcement.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(input.content !== undefined ? { content: input.content.trim() } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.eventDate !== undefined ? { eventDate: nextEventDate } : {}),
        ...(input.location !== undefined ? { location: input.location?.trim() || null } : {}),
        ...(input.isPinned !== undefined ? { isPinned: input.isPinned } : {}),
      },
    });
    await recordAuditLog(
      {
        actorId: actor.id,
        action: "ANNOUNCEMENT_UPDATED",
        entityType: "Announcement",
        entityId: updated.id,
        summary: `Updated ${updated.category}: "${updated.title}" (pinned=${updated.isPinned})`,
      },
      tx
    );
    return updated;
  });
}

export async function deleteAnnouncement(
  actor: SessionUser,
  id: string,
  db: PrismaClient = defaultPrisma
) {
  if (!isAdminOrSuper(actor.role)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Only Admins and Super Admins can archive announcements"
    );
  }
  const existing = await db.announcement.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "Announcement not found");
  }

  await db.$transaction(async (tx) => {
    await tx.announcement.update({
      where: { id },
      data: { isActive: false, isPinned: false },
    });
    await recordAuditLog(
      {
        actorId: actor.id,
        action: "ANNOUNCEMENT_ARCHIVED",
        entityType: "Announcement",
        entityId: id,
        summary: `Archived ${existing.category}: "${existing.title}"`,
      },
      tx
    );
  });
}
