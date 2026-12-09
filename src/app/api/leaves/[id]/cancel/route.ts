import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getEffectiveNow } from "@/lib/demo-clock";
import { cancelOrRevokeLeaveRequest } from "@/lib/leave-service";
import { handleApiError } from "@/lib/http";

const CancelSchema = z
  .object({
    reason: z.string().max(300).optional(),
  })
  .optional();

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const raw = await req.text();
    const parsed = CancelSchema.parse(raw ? JSON.parse(raw) : undefined);
    const { now } = await getEffectiveNow();
    const request = await cancelOrRevokeLeaveRequest(
      actor,
      id,
      parsed?.reason,
      undefined,
      now
    );
    return NextResponse.json({ request });
  } catch (err) {
    return handleApiError(err);
  }
}
