import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getEffectiveNow } from "@/lib/demo-clock";
import { performClockOut } from "@/lib/attendance-engine";
import { handleApiError } from "@/lib/http";

const ClockOutSchema = z
  .object({
    confirmUndertime: z.boolean().optional(),
    undertimeReason: z.string().max(300).optional(),
  })
  .optional();

export async function POST(req: Request) {
  try {
    const actor = await requireAuth();
    const rawBody = await req.text();
    const parsed = ClockOutSchema.parse(rawBody ? JSON.parse(rawBody) : undefined) ?? {};
    const { now } = await getEffectiveNow();

    const result = await performClockOut(actor.id, now, parsed);

    if (result.status === "REQUIRES_UNDERTIME_CONFIRMATION") {
      return NextResponse.json(
        {
          requiresUndertimeConfirmation: true,
          undertimeMinutes: result.undertimeMinutes,
          scheduledEndAt: result.scheduledEndAt.toISOString(),
          serverTime: result.serverTime.toISOString(),
          message: "Clocking out now will mean undertime.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ record: result.record });
  } catch (err) {
    return handleApiError(err);
  }
}
