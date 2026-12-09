import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getEffectiveNow } from "@/lib/demo-clock";
import {
  getCompanyRules,
  getMergedDtrRows,
  serializeDtrCsv,
} from "@/lib/attendance-engine";
import { addDaysToWorkDate, getWorkDateInTz } from "@/lib/time";
import { handleApiError } from "@/lib/http";

export async function GET(req: Request) {
  try {
    const actor = await requireAuth();
    const { now } = await getEffectiveNow();
    const rules = await getCompanyRules();
    const today = getWorkDateInTz(now, rules.timezone);

    const { searchParams } = new URL(req.url);
    const endDate = searchParams.get("endDate") || today;
    const startDate = searchParams.get("startDate") || addDaysToWorkDate(endDate, -13);
    const departmentId = searchParams.get("departmentId") || undefined;
    const userId = searchParams.get("userId") || undefined;
    const statusFilter = searchParams.get("status") || "ALL";
    const search = searchParams.get("search") || undefined;

    const { rows } = await getMergedDtrRows({
      actor,
      startDate,
      endDate,
      effectiveNow: now,
      departmentId,
      userId,
      statusFilter,
      search,
    });

    const csv = serializeDtrCsv(rows, rules.timezone);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="dtr-${startDate}-to-${endDate}.csv"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
