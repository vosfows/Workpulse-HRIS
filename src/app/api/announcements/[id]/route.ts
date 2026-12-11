import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import {
  AnnouncementCategorySchema,
  MAX_ANNOUNCEMENT_IMAGE_DATA_URI_LENGTH,
} from "@/lib/constants";
import { deleteAnnouncement, updateAnnouncement } from "@/lib/announcement-service";
import { WORK_DATE_REGEX } from "@/lib/time";
import { handleApiError } from "@/lib/http";

const UpdateSchema = z.object({
  title: z.string().min(3).max(120).optional(),
  content: z.string().min(3).max(1500).optional(),
  category: AnnouncementCategorySchema.optional(),
  eventDate: z.string().regex(WORK_DATE_REGEX).nullable().optional().or(z.literal("")),
  location: z.string().max(120).nullable().optional(),
  imageUrl: z.string().max(MAX_ANNOUNCEMENT_IMAGE_DATA_URI_LENGTH).nullable().optional(),
  isPinned: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const parsed = UpdateSchema.parse(await req.json());
    const announcement = await updateAnnouncement(actor, id, {
      ...parsed,
      ...(parsed.eventDate !== undefined ? { eventDate: parsed.eventDate || null } : {}),
    });
    return NextResponse.json({ announcement });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    await deleteAnnouncement(actor, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
