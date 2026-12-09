import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { createDepartment } from "@/lib/admin-service";
import { handleApiError } from "@/lib/http";

const CreateDepartmentSchema = z.object({
  name: z.string().min(2, "Department name is required").max(80),
  description: z.string().max(240).nullable().optional(),
});

export async function GET(req: Request) {
  try {
    await requireAuth();
    const { searchParams } = new URL(req.url);
    const includeInactive = searchParams.get("includeInactive") === "true";

    const departments = await prisma.department.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: { _count: { select: { users: { where: { isActive: true } } } } },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({
      departments: departments.map((d) => ({
        id: d.id,
        name: d.name,
        description: d.description,
        isActive: d.isActive,
        activeMemberCount: d._count.users,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const actor = await requireAuth();
    const parsed = CreateDepartmentSchema.parse(await req.json());
    const department = await createDepartment(actor, parsed);
    return NextResponse.json({ department }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
