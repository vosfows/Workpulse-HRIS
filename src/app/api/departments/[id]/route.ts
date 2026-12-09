import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { updateDepartment } from "@/lib/admin-service";
import { handleApiError } from "@/lib/http";

const UpdateDeptSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  description: z.string().max(240).nullable().optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const parsed = UpdateDeptSchema.parse(await req.json());
    const department = await updateDepartment(actor, id, parsed);
    return NextResponse.json({ department });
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
    const department = await updateDepartment(actor, id, { isActive: false });
    return NextResponse.json({ department });
  } catch (err) {
    return handleApiError(err);
  }
}
