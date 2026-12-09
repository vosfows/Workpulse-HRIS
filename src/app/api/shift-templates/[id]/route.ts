import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { HHMM_REGEX } from "@/lib/time";
import { AppError, handleApiError } from "@/lib/http";

const UpdateTemplateSchema = z.object({
  name: z.string().min(2).max(60).optional(),
  startTime: z.string().regex(HHMM_REGEX).optional(),
  endTime: z.string().regex(HHMM_REGEX).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireRole(["SUPER_ADMIN", "ADMIN"]);
    const { id } = await context.params;
    const parsed = UpdateTemplateSchema.parse(await req.json());
    const existing = await prisma.shiftTemplate.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, "NOT_FOUND", "Shift template not found");
    }
    const nextStart = parsed.startTime ?? existing.startTime;
    const nextEnd = parsed.endTime ?? existing.endTime;
    if (nextStart === nextEnd) {
      throw new AppError(400, "INVALID_SHIFT", "Start and end times cannot be identical");
    }
    const template = await prisma.shiftTemplate.update({
      where: { id },
      data: {
        ...parsed,
        ...(parsed.name ? { name: parsed.name.trim() } : {}),
      },
    });
    return NextResponse.json({ template });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireRole(["SUPER_ADMIN", "ADMIN"]);
    const { id } = await context.params;
    const existing = await prisma.shiftTemplate.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, "NOT_FOUND", "Shift template not found");
    }
    await prisma.shiftTemplate.update({
      where: { id },
      data: { isActive: false },
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
