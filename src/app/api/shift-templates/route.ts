import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { HHMM_REGEX } from "@/lib/time";
import { AppError, handleApiError } from "@/lib/http";

const TemplateSchema = z.object({
  name: z.string().min(2, "Template name is required").max(60),
  startTime: z.string().regex(HHMM_REGEX, "Start time must be HH:mm"),
  endTime: z.string().regex(HHMM_REGEX, "End time must be HH:mm"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#4F46E5"),
});

export async function GET() {
  try {
    await requireAuth();
    const templates = await prisma.shiftTemplate.findMany({
      where: { isActive: true },
      orderBy: { startTime: "asc" },
    });
    return NextResponse.json({ templates });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    await requireRole(["SUPER_ADMIN", "ADMIN"]);
    const parsed = TemplateSchema.parse(await req.json());
    if (parsed.startTime === parsed.endTime) {
      throw new AppError(400, "INVALID_SHIFT", "Start and end times cannot be identical");
    }
    const existing = await prisma.shiftTemplate.findUnique({
      where: { name: parsed.name.trim() },
    });
    if (existing && existing.isActive) {
      throw new AppError(409, "DUPLICATE_NAME", "A shift template with that name already exists");
    }
    const template = existing
      ? await prisma.shiftTemplate.update({
          where: { id: existing.id },
          data: { ...parsed, name: parsed.name.trim(), isActive: true },
        })
      : await prisma.shiftTemplate.create({
          data: { ...parsed, name: parsed.name.trim() },
        });
    return NextResponse.json({ template }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
