import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getEffectiveNow } from "@/lib/demo-clock";
import { performClockIn } from "@/lib/attendance-engine";
import { handleApiError } from "@/lib/http";

export async function POST() {
  try {
    const actor = await requireAuth();
    const { now } = await getEffectiveNow();
    const record = await performClockIn(actor.id, now);
    return NextResponse.json({ record }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
