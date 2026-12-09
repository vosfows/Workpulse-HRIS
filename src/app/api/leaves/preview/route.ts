import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { calculateLeaveDays, getLeaveBalancesWithPending } from "@/lib/leave-service";
import { handleApiError } from "@/lib/http";

export async function GET(req: Request) {
  try {
    const actor = await requireAuth();
    const { searchParams } = new URL(req.url);
    const startDate = searchParams.get("startDate") || "";
    const endDate = searchParams.get("endDate") || "";
    const leaveTypeId = searchParams.get("leaveTypeId") || "";

    const { daysCount, countedDates, year } = await calculateLeaveDays(
      actor.id,
      startDate,
      endDate
    );

    let availableDays: number | null = null;
    if (leaveTypeId) {
      const balances = await getLeaveBalancesWithPending(actor.id, year);
      const match = balances.find((b) => b.leaveTypeId === leaveTypeId);
      availableDays = match ? match.availableDays : null;
    }

    return NextResponse.json({ daysCount, countedDates, year, availableDays });
  } catch (err) {
    return handleApiError(err);
  }
}
