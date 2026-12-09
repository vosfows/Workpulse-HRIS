import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { updateLeaveType } from "@/lib/admin-service";
import { handleApiError } from "@/lib/http";

const UpdateLeaveTypeSchema = z.object({
  name: z.string().min(2).max(60).optional(),
  code: z.string().min(1).max(10).optional(),
  annualAllowance: z.number().min(0).max(365).optional(),
  isPaid: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const parsed = UpdateLeaveTypeSchema.parse(await req.json());
    const leaveType = await updateLeaveType(actor, id, parsed);
    return NextResponse.json({ leaveType });
  } catch (err) {
    return handleApiError(err);
  }
}
