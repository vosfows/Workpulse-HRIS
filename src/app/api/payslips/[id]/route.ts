import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getCompanyRules } from "@/lib/attendance-engine";
import {
  deleteDraftPayslip,
  getPayslipById,
  updatePayslip,
} from "@/lib/payslip-service";
import { WORK_DATE_REGEX } from "@/lib/time";
import { handleApiError } from "@/lib/http";

const UpdatePayslipSchema = z.object({
  status: z.enum(["DRAFT", "PUBLISHED"]).optional(),
  payDate: z.string().regex(WORK_DATE_REGEX).optional(),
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

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const [payslip, rules] = await Promise.all([
      getPayslipById(actor, id),
      getCompanyRules(),
    ]);
    return NextResponse.json({
      payslip,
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

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const parsed = UpdatePayslipSchema.parse(await req.json());
    const payslip = await updatePayslip(actor, id, parsed);
    return NextResponse.json({ payslip });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    await deleteDraftPayslip(actor, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
