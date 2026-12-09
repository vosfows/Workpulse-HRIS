import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getCompanyRules } from "@/lib/attendance-engine";
import { createPayslip, listPayslips } from "@/lib/payslip-service";
import { WORK_DATE_REGEX } from "@/lib/time";
import { handleApiError } from "@/lib/http";

const CreatePayslipSchema = z.object({
  userId: z.string().min(1),
  periodStart: z.string().regex(WORK_DATE_REGEX),
  periodEnd: z.string().regex(WORK_DATE_REGEX),
  payDate: z.string().regex(WORK_DATE_REGEX),
  status: z.enum(["DRAFT", "PUBLISHED"]).default("DRAFT"),
  basicPay: z.number().min(0).optional(),
  overtimePay: z.number().min(0).optional(),
  holidayPay: z.number().min(0).optional(),
  restdayPay: z.number().min(0).optional(),
  allowances: z.number().min(0).optional(),
  lateDeduction: z.number().min(0).optional(),
  undertimeDeduction: z.number().min(0).optional(),
  sssDeduction: z.number().min(0).optional(),
  philhealthDeduction: z.number().min(0).optional(),
  pagibigDeduction: z.number().min(0).optional(),
  taxDeduction: z.number().min(0).optional(),
  otherDeductions: z.number().min(0).optional(),
  notes: z.string().max(400).nullable().optional(),
});

export async function GET(req: Request) {
  try {
    const actor = await requireAuth();
    const { searchParams } = new URL(req.url);
    const scope = (searchParams.get("scope") || undefined) as "mine" | "team" | undefined;
    const userId = searchParams.get("userId") || undefined;
    const status = searchParams.get("status") || undefined;

    const [payslips, rules] = await Promise.all([
      listPayslips(actor, { scope, userId, status }),
      getCompanyRules(),
    ]);

    return NextResponse.json({
      payslips,
      company: {
        companyName: rules.companyName,
        brandColor: rules.brandColor,
        currencyCode: rules.currencyCode,
        currencySymbol: rules.currencySymbol,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const actor = await requireAuth();
    const parsed = CreatePayslipSchema.parse(await req.json());
    const payslip = await createPayslip(actor, parsed);
    return NextResponse.json({ payslip }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
