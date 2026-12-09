import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import {
  AttendanceRequestTypeSchema,
  DisputeCategorySchema,
} from "@/lib/constants";
import {
  countReviewablePendingRequests,
  createAttendanceRequest,
  listAttendanceRequests,
} from "@/lib/attendance-request-service";
import { HHMM_REGEX, WORK_DATE_REGEX } from "@/lib/time";
import { handleApiError } from "@/lib/http";

const CreateSchema = z.object({
  type: AttendanceRequestTypeSchema,
  targetDate: z.string().regex(WORK_DATE_REGEX, "Target date must be YYYY-MM-DD"),
  requestedStartTime: z.string().regex(HHMM_REGEX).nullable().optional().or(z.literal("")),
  requestedEndTime: z.string().regex(HHMM_REGEX).nullable().optional().or(z.literal("")),
  disputeCategory: DisputeCategorySchema.nullable().optional(),
  reason: z.string().min(3, "Reason is required").max(500),
});

export async function GET(req: Request) {
  try {
    const actor = await requireAuth();
    const { searchParams } = new URL(req.url);
    const scope = (searchParams.get("scope") || "mine") as "mine" | "queue" | "all";
    const type = searchParams.get("type") || "ALL";
    const status = searchParams.get("status") || "ALL";

    const [requests, counts] = await Promise.all([
      listAttendanceRequests(actor, { scope, type, status }),
      countReviewablePendingRequests(actor),
    ]);

    return NextResponse.json({ requests, counts });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const actor = await requireAuth();
    const parsed = CreateSchema.parse(await req.json());
    const request = await createAttendanceRequest(actor, {
      ...parsed,
      requestedStartTime: parsed.requestedStartTime || null,
      requestedEndTime: parsed.requestedEndTime || null,
      disputeCategory: parsed.disputeCategory || null,
    });
    return NextResponse.json({ request }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
