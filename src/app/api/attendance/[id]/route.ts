import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { updateManualAttendance } from "@/lib/attendance-engine";
import { handleApiError } from "@/lib/http";

const ManualEditSchema = z.object({
  clockInAt: z.string().datetime(),
  clockOutAt: z.string().datetime().nullable().optional(),
  adjustmentReason: z.string().min(1, "Adjustment reason is required").max(300),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const parsed = ManualEditSchema.parse(await req.json());
    const record = await updateManualAttendance(actor, id, parsed);
    return NextResponse.json({ record });
  } catch (err) {
    return handleApiError(err);
  }
}
