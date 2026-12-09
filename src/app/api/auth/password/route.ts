import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { AppError, handleApiError } from "@/lib/http";

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters")
    .max(128),
});

export async function PATCH(req: Request) {
  try {
    const actor = await requireAuth();
    const parsed = ChangePasswordSchema.parse(await req.json());

    const record = await prisma.user.findUnique({ where: { id: actor.id } });
    if (!record) {
      throw new AppError(404, "USER_NOT_FOUND", "Account not found");
    }

    const matches = await verifyPassword(parsed.currentPassword, record.passwordHash);
    if (!matches) {
      throw new AppError(400, "INVALID_PASSWORD", "Current password is incorrect");
    }

    const nextHash = await hashPassword(parsed.newPassword);
    await prisma.user.update({
      where: { id: actor.id },
      data: { passwordHash: nextHash },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
