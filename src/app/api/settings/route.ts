import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, requireAuth } from "@/lib/auth";
import { isDemoMode } from "@/lib/demo-clock";
import { getCompanyRules } from "@/lib/attendance-engine";
import { updateCompanySettings } from "@/lib/admin-service";
import { handleApiError } from "@/lib/http";

const UpdateSettingsSchema = z.object({
  companyName: z.string().min(2, "Company name is required").max(80).optional(),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex color like #4F46E5").optional(),
  timezone: z.string().min(1).max(80).optional(),
  lateGraceMinutes: z.number().int().min(0).max(120).optional(),
  undertimeCutoffOffsetMinutes: z.number().int().min(0).max(60).optional(),
  defaultWorkDays: z.string().min(1).max(20).optional(),
  currencyCode: z.string().min(3).max(6).optional(),
  currencySymbol: z.string().min(1).max(4).optional(),
  showPhHolidays: z.boolean().optional(),
});

export async function GET() {
  try {
    const user = await getCurrentUser();
    const rules = await getCompanyRules();
    if (!user) {
      // Public branding subset for the Login screen
      return NextResponse.json({
        companyName: rules.companyName,
        brandColor: rules.brandColor,
        demoMode: isDemoMode(),
      });
    }
    return NextResponse.json({
      settings: rules,
      demoMode: isDemoMode(),
      envForceDisablePhHolidays: process.env.SHOW_PH_HOLIDAYS === "false",
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const actor = await requireAuth();
    const parsed = UpdateSettingsSchema.parse(await req.json());
    const settings = await updateCompanySettings(actor, parsed);
    return NextResponse.json({ settings });
  } catch (err) {
    return handleApiError(err);
  }
}
