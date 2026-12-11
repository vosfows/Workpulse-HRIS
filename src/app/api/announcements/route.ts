import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import {
  AnnouncementCategorySchema,
  MAX_ANNOUNCEMENT_IMAGE_DATA_URI_LENGTH,
} from "@/lib/constants";
import { createAnnouncement, listAnnouncements } from "@/lib/announcement-service";
import { WORK_DATE_REGEX } from "@/lib/time";
import { handleApiError } from "@/lib/http";

const CreateSchema = z.object({
  title: z.string().min(3, "Title is required").max(120),
  content: z.string().min(3, "Content is required").max(1500),
  category: AnnouncementCategorySchema.default("ANNOUNCEMENT"),
  eventDate: z.string().regex(WORK_DATE_REGEX).nullable().optional().or(z.literal("")),
  location: z.string().max(120).nullable().optional(),
  imageUrl: z.string().max(MAX_ANNOUNCEMENT_IMAGE_DATA_URI_LENGTH).nullable().optional(),
  isPinned: z.boolean().optional(),
});

export async function GET(req: Request) {
  try {
    await requireAuth();
    const { searchParams } = new URL(req.url);
    const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") || 20) || 20));
    const announcements = await listAnnouncements({ limit });
    return NextResponse.json({ announcements });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const actor = await requireAuth();
    const parsed = CreateSchema.parse(await req.json());
    const announcement = await createAnnouncement(actor, {
      ...parsed,
      eventDate: parsed.eventDate || null,
    });
    return NextResponse.json({ announcement }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
