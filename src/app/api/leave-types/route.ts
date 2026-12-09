import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { createLeaveType } from "@/lib/admin-service";
import { handleApiError } from "@/lib/http";

const CreateLeaveTypeSchema = z.object({
  name: z.string().min(2, "Leave type name is required").max(60),
  code: z.string().min(1, "Code is required").max(10),
  annualAllowance: z.number().min(0).max(365),
  isPaid: z.boolean().default(true),
});

export async function GET(req: Request) {
  try {
    await requireAuth();
    const { searchParams } = new URL(req.url);
    const includeInactive = searchParams.get("includeInactive") === "true";

    const leaveTypes = await prisma.leaveType.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: { name: "asc" },
    });
    return NextResponse.json({ leaveTypes });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const actor = await requireAuth();
    const parsed = CreateLeaveTypeSchema.parse(await req.json());
    const leaveType = await createLeaveType(actor, parsed);
    return NextResponse.json({ leaveType }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
