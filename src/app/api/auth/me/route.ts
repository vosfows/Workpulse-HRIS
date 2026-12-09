import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { isDemoMode } from "@/lib/demo-clock";
import { handleApiError } from "@/lib/http";

export async function GET() {
  try {
    const user = await requireAuth();
    return NextResponse.json({ user, demoMode: isDemoMode() });
  } catch (err) {
    return handleApiError(err);
  }
}
