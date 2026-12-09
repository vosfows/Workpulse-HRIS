import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { DEFAULT_COMPANY_SETTINGS } from "@/lib/constants";
import {
  DEMO_CLOCK_COOKIE,
  getEffectiveNow,
  isDemoMode,
  signDemoTimestamp,
} from "@/lib/demo-clock";
import { getWorkDateInTz, HHMM_REGEX, WORK_DATE_REGEX, zonedDateTimeToUtc } from "@/lib/time";
import { AppError, handleApiError } from "@/lib/http";

const SetClockSchema = z.union([
  z.object({
    iso: z.string().datetime(),
  }),
  z.object({
    time: z.string().regex(HHMM_REGEX, "Time must be HH:mm"),
    workDate: z.string().regex(WORK_DATE_REGEX).optional(),
  }),
]);

export async function GET() {
  try {
    if (!isDemoMode()) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    await requireAuth();
    const { now, isSimulated } = await getEffectiveNow();
    return NextResponse.json({ now: now.toISOString(), isSimulated });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    if (!isDemoMode()) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    await requireAuth();
    const parsed = SetClockSchema.parse(await req.json());

    let targetDate: Date;
    if ("iso" in parsed) {
      targetDate = new Date(parsed.iso);
      if (Number.isNaN(targetDate.getTime())) {
        throw new AppError(400, "INVALID_TIME", "Invalid timestamp");
      }
    } else {
      const settings =
        (await prisma.companySettings.findUnique({ where: { id: "default" } })) ??
        DEFAULT_COMPANY_SETTINGS;
      const baseWorkDate =
        parsed.workDate ?? getWorkDateInTz(new Date(), settings.timezone);
      targetDate = zonedDateTimeToUtc(baseWorkDate, parsed.time, settings.timezone);
    }

    const signed = signDemoTimestamp(targetDate.toISOString());
    const res = NextResponse.json({
      now: targetDate.toISOString(),
      isSimulated: true,
    });
    res.cookies.set(DEMO_CLOCK_COOKIE, signed, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 86_400,
    });
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE() {
  try {
    if (!isDemoMode()) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    await requireAuth();
    const res = NextResponse.json({
      now: new Date().toISOString(),
      isSimulated: false,
    });
    res.cookies.set(DEMO_CLOCK_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
