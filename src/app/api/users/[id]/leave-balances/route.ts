import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { adjustLeaveBalance } from "@/lib/leave-service";
import { handleApiError } from "@/lib/http";

const AdjustBalanceSchema = z.object({
  leaveTypeId: z.string().min(1),
  year: z.number().int().min(2020).max(2100),
  allocatedDays: z.number().min(0).max(365),
  reason: z.string().min(2, "Provide a brief adjustment reason").max(300),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const parsed = AdjustBalanceSchema.parse(await req.json());
    const balance = await adjustLeaveBalance(actor, {
      targetUserId: id,
      ...parsed,
    });
    return NextResponse.json({ balance });
  } catch (err) {
    return handleApiError(err);
  }
}
