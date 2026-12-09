import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { deleteSchedule } from "@/lib/schedule-service";
import { handleApiError } from "@/lib/http";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    await deleteSchedule(actor, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
