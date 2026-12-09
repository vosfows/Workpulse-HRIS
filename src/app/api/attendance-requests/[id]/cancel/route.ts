import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { cancelAttendanceRequest } from "@/lib/attendance-request-service";
import { handleApiError } from "@/lib/http";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const request = await cancelAttendanceRequest(actor, id);
    return NextResponse.json({ request });
  } catch (err) {
    return handleApiError(err);
  }
}
