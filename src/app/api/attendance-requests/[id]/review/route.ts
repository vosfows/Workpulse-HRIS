import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { reviewAttendanceRequest } from "@/lib/attendance-request-service";
import { handleApiError } from "@/lib/http";

const ReviewSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  reviewNote: z.string().max(400).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const parsed = ReviewSchema.parse(await req.json());
    const request = await reviewAttendanceRequest(actor, id, parsed);
    return NextResponse.json({ request });
  } catch (err) {
    return handleApiError(err);
  }
}
