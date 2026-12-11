import { pathToFileURL } from "node:url";
import type { PrismaClient } from "@prisma/client";
import { createPrismaClient } from "../src/lib/db";
import { DEFAULT_COMPANY_SETTINGS } from "../src/lib/constants";
import { hashPassword } from "../src/lib/password";

function workDateInTz(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

function addDays(workDate: string, delta: number): string {
  const [y, m, d] = workDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

function isoWeekday(workDate: string): number {
  const [y, m, d] = workDate.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 0 ? 7 : dow; // 1=Mon..7=Sun
}

function nextWeekday(workDate: string, minOffset: number): string {
  let offset = minOffset;
  while (isoWeekday(addDays(workDate, offset)) > 5) {
    offset++;
  }
  return addDays(workDate, offset);
}

function manilaToUtc(workDate: string, hhmm: string): Date {
  // Asia/Manila is fixed UTC+08:00 year-round (no DST)
  return new Date(`${workDate}T${hhmm}:00+08:00`);
}

export async function seedDatabase(
  client: PrismaClient,
  referenceDate: Date = new Date()
): Promise<void> {
  const tz = DEFAULT_COMPANY_SETTINGS.timezone;
  const today = workDateInTz(referenceDate, tz);
  const year = Number(today.slice(0, 4));

  // 1. Company Settings
  await client.companySettings.upsert({
    where: { id: DEFAULT_COMPANY_SETTINGS.id },
    update: {},
    create: { ...DEFAULT_COMPANY_SETTINGS },
  });

  // 2. Departments
  const deptSpecs = [
    { name: "People & Operations", description: "HR, workplace ops, and administration" },
    { name: "Engineering", description: "Product engineering and platform teams" },
    { name: "Design & Product", description: "Product design, research, and management" },
    { name: "Customer Success", description: "Client onboarding and support operations" },
  ];
  const deptMap = new Map<string, string>();
  for (const d of deptSpecs) {
    const row = await client.department.upsert({
      where: { name: d.name },
      update: { description: d.description },
      create: d,
    });
    deptMap.set(d.name, row.id);
  }

  // 3. Shift Templates
  const templateSpecs = [
    { name: "Regular Day", startTime: "09:00", endTime: "18:00", color: "#4F46E5" },
    { name: "Early Shift", startTime: "07:00", endTime: "16:00", color: "#0D9488" },
    { name: "Mid Shift", startTime: "13:00", endTime: "22:00", color: "#D97706" },
    { name: "Night Shift", startTime: "22:00", endTime: "06:00", color: "#7C3AED" },
  ];
  for (const t of templateSpecs) {
    await client.shiftTemplate.upsert({
      where: { name: t.name },
      update: { startTime: t.startTime, endTime: t.endTime, color: t.color },
      create: t,
    });
  }

  // 4. Leave Types
  const leaveTypeSpecs = [
    { name: "Vacation Leave", code: "VL", annualAllowance: 15, isPaid: true },
    { name: "Sick Leave", code: "SL", annualAllowance: 10, isPaid: true },
    { name: "Emergency Leave", code: "EL", annualAllowance: 5, isPaid: true },
    { name: "Unpaid Leave", code: "UL", annualAllowance: 0, isPaid: false },
  ];
  const leaveTypeMap = new Map<string, string>();
  for (const lt of leaveTypeSpecs) {
    const row = await client.leaveType.upsert({
      where: { code: lt.code },
      update: {},
      create: lt,
    });
    leaveTypeMap.set(lt.code, row.id);
  }

  // 5. Users (1 Super Admin, 2 Admins, 6 Employees)
  const demoPasswordHash = await hashPassword("Password123!");
  const userSpecs = [
    {
      employeeCode: "EMP-001",
      name: "Elena Vance",
      email: "superadmin@company.com",
      role: "SUPER_ADMIN",
      jobTitle: "VP of People & Operations",
      dept: "People & Operations",
      monthlySalary: 110000,
    },
    {
      employeeCode: "EMP-002",
      name: "Marcus Rivera",
      email: "admin@company.com",
      role: "ADMIN",
      jobTitle: "HR Manager",
      dept: "People & Operations",
      monthlySalary: 72000,
    },
    {
      employeeCode: "EMP-003",
      name: "Clara Mendoza",
      email: "hr.ops@company.com",
      role: "ADMIN",
      jobTitle: "People Operations Lead",
      dept: "People & Operations",
      monthlySalary: 62000,
    },
    {
      employeeCode: "EMP-004",
      name: "Maya Santos",
      email: "employee@company.com",
      role: "EMPLOYEE",
      jobTitle: "Senior Product Designer",
      dept: "Design & Product",
      monthlySalary: 58000,
    },
    {
      employeeCode: "EMP-005",
      name: "Liam Chen",
      email: "liam.chen@company.com",
      role: "EMPLOYEE",
      jobTitle: "Full-Stack Engineer",
      dept: "Engineering",
      monthlySalary: 68000,
    },
    {
      employeeCode: "EMP-006",
      name: "Sofia Reyes",
      email: "sofia.reyes@company.com",
      role: "EMPLOYEE",
      jobTitle: "Frontend Engineer",
      dept: "Engineering",
      monthlySalary: 54000,
    },
    {
      employeeCode: "EMP-007",
      name: "Noah Bautista",
      email: "noah.bautista@company.com",
      role: "EMPLOYEE",
      jobTitle: "Customer Success Specialist",
      dept: "Customer Success",
      monthlySalary: 42000,
    },
    {
      employeeCode: "EMP-008",
      name: "Aria Lim",
      email: "aria.lim@company.com",
      role: "EMPLOYEE",
      jobTitle: "Support Operations Analyst",
      dept: "Customer Success",
      monthlySalary: 45000,
    },
    {
      employeeCode: "EMP-009",
      name: "Daniel Cruz",
      email: "daniel.cruz@company.com",
      role: "EMPLOYEE",
      jobTitle: "QA Engineer",
      dept: "Engineering",
      monthlySalary: 48000,
    },
  ];

  const userMap = new Map<string, string>();
  for (const u of userSpecs) {
    const existing = await client.user.findUnique({ where: { email: u.email } });
    if (existing) {
      if (existing.monthlySalary === 0) {
        await client.user.update({
          where: { id: existing.id },
          data: { monthlySalary: u.monthlySalary },
        });
      }
      userMap.set(u.email, existing.id);
    } else {
      const created = await client.user.create({
        data: {
          employeeCode: u.employeeCode,
          name: u.name,
          email: u.email,
          passwordHash: demoPasswordHash,
          role: u.role,
          jobTitle: u.jobTitle,
          departmentId: deptMap.get(u.dept) ?? null,
          monthlySalary: u.monthlySalary,
          hireDate: new Date(`${year}-01-15T00:00:00.000Z`),
          isActive: true,
        },
      });
      userMap.set(u.email, created.id);
    }
  }

  const superAdminId = userMap.get("superadmin@company.com")!;
  const adminId = userMap.get("admin@company.com")!;
  const mayaId = userMap.get("employee@company.com")!;
  const liamId = userMap.get("liam.chen@company.com")!;
  const sofiaId = userMap.get("sofia.reyes@company.com")!;
  const noahId = userMap.get("noah.bautista@company.com")!;
  const ariaId = userMap.get("aria.lim@company.com")!;
  const danielId = userMap.get("daniel.cruz@company.com")!;

  // 6. Leave Balances for current year
  for (const userId of userMap.values()) {
    for (const lt of leaveTypeSpecs) {
      const leaveTypeId = leaveTypeMap.get(lt.code)!;
      await client.leaveBalance.upsert({
        where: { userId_leaveTypeId_year: { userId, leaveTypeId, year } },
        update: {},
        create: {
          userId,
          leaveTypeId,
          year,
          allocatedDays: lt.annualAllowance,
          usedDays: 0,
        },
      });
    }
  }

  // 7. Schedules: 7 days back through 10 days ahead (always includes today 09:00-18:00 for demo accounts)
  const allUserIds = Array.from(userMap.values());
  for (let offset = -7; offset <= 10; offset++) {
    const workDate = addDays(today, offset);
    const dow = isoWeekday(workDate);
    const isWeekend = dow === 6 || dow === 7;

    for (const uid of allUserIds) {
      const isNightWorker = uid === ariaId;
      const isEarlyWorker = uid === noahId;
      const forceWorkToday = offset === 0; // Ensure demo works even if run on a weekend
      const isRestDay = forceWorkToday ? false : isWeekend;
      const startTime = isNightWorker ? "22:00" : isEarlyWorker ? "07:00" : "09:00";
      const endTime = isNightWorker ? "06:00" : isEarlyWorker ? "16:00" : "18:00";
      const isOvernight = endTime <= startTime;

      await client.schedule.upsert({
        where: { userId_workDate: { userId: uid, workDate } },
        update: {},
        create: {
          userId: uid,
          workDate,
          startTime,
          endTime,
          isOvernight,
          isRestDay,
          createdById: adminId,
        },
      });
    }
  }

  // 8. Historical & Today Attendance Records (Demo accounts remain NOT clocked in today so user can test Clock In immediately)
  const d1 = addDays(today, -1);
  const d2 = addDays(today, -2);
  const d3 = addDays(today, -3);

  const attendanceSeeds = [
    // Maya: 3 days ago On Time, 2 days ago Late (14m), 1 day ago On Time + Undertime (30m)
    {
      userId: mayaId,
      workDate: d3,
      start: "09:00",
      end: "18:00",
      inTime: "08:54",
      outTime: "18:04",
      isLate: false,
      lateMinutes: 0,
      isUndertime: false,
      undertimeMinutes: 0,
      undertimeReason: null,
      workedMinutes: 550,
      status: "COMPLETED",
    },
    {
      userId: mayaId,
      workDate: d2,
      start: "09:00",
      end: "18:00",
      inTime: "09:14",
      outTime: "18:05",
      isLate: true,
      lateMinutes: 14,
      isUndertime: false,
      undertimeMinutes: 0,
      undertimeReason: null,
      workedMinutes: 531,
      status: "COMPLETED",
    },
    {
      userId: mayaId,
      workDate: d1,
      start: "09:00",
      end: "18:00",
      inTime: "08:58",
      outTime: "17:30",
      isLate: false,
      lateMinutes: 0,
      isUndertime: true,
      undertimeMinutes: 30,
      undertimeReason: "Dental appointment",
      workedMinutes: 512,
      status: "COMPLETED",
    },
    // Liam: Yesterday missed clock-out (needs Admin correction demo), Today clocked in On Time
    {
      userId: liamId,
      workDate: d2,
      start: "09:00",
      end: "18:00",
      inTime: "08:55",
      outTime: null,
      isLate: false,
      lateMinutes: 0,
      isUndertime: false,
      undertimeMinutes: 0,
      undertimeReason: null,
      workedMinutes: 0,
      status: "MISSED_CLOCK_OUT",
    },
    {
      userId: liamId,
      workDate: today,
      start: "09:00",
      end: "18:00",
      inTime: "08:52",
      outTime: null,
      isLate: false,
      lateMinutes: 0,
      isUndertime: false,
      undertimeMinutes: 0,
      undertimeReason: null,
      workedMinutes: 0,
      status: "CLOCKED_IN",
    },
    // Sofia: Today clocked in Late (12m)
    {
      userId: sofiaId,
      workDate: today,
      start: "09:00",
      end: "18:00",
      inTime: "09:12",
      outTime: null,
      isLate: true,
      lateMinutes: 12,
      isUndertime: false,
      undertimeMinutes: 0,
      undertimeReason: null,
      workedMinutes: 0,
      status: "CLOCKED_IN",
    },
    // Noah: Early shift 07:00-16:00, clocked in On Time today
    {
      userId: noahId,
      workDate: today,
      start: "07:00",
      end: "16:00",
      inTime: "06:55",
      outTime: null,
      isLate: false,
      lateMinutes: 0,
      isUndertime: false,
      undertimeMinutes: 0,
      undertimeReason: null,
      workedMinutes: 0,
      status: "CLOCKED_IN",
    },
  ];

  for (const a of attendanceSeeds) {
    const sched = await client.schedule.findUnique({
      where: { userId_workDate: { userId: a.userId, workDate: a.workDate } },
    });
    if (sched && sched.isRestDay) {
      await client.schedule.update({
        where: { id: sched.id },
        data: { isRestDay: false, startTime: a.start, endTime: a.end },
      });
    }
    await client.attendanceRecord.upsert({
      where: { userId_workDate: { userId: a.userId, workDate: a.workDate } },
      update: {},
      create: {
        userId: a.userId,
        scheduleId: sched?.id ?? null,
        workDate: a.workDate,
        scheduledStartAt: manilaToUtc(a.workDate, a.start),
        scheduledEndAt: manilaToUtc(a.workDate, a.end),
        clockInAt: manilaToUtc(a.workDate, a.inTime),
        clockOutAt: a.outTime ? manilaToUtc(a.workDate, a.outTime) : null,
        isLate: a.isLate,
        lateMinutes: a.lateMinutes,
        isUndertime: a.isUndertime,
        undertimeMinutes: a.undertimeMinutes,
        undertimeReason: a.undertimeReason,
        workedMinutes: a.workedMinutes,
        status: a.status,
      },
    });
  }

  // 9. Sample Leave Requests (idempotent check: seed only if no leave requests exist yet)
  const existingLeaveCount = await client.leaveRequest.count();
  if (existingLeaveCount === 0) {
    const vlId = leaveTypeMap.get("VL")!;
    const slId = leaveTypeMap.get("SL")!;
    const elId = leaveTypeMap.get("EL")!;

    // Pick safe future dates within the same calendar year
    const safeOffset = (days: number) => {
      const candidate = addDays(today, days);
      return Number(candidate.slice(0, 4)) === year ? candidate : today;
    };

    // Approved leave for Daniel today (shows On Leave in Today's Team Pulse!)
    await client.leaveRequest.create({
      data: {
        userId: danielId,
        leaveTypeId: slId,
        startDate: today,
        endDate: today,
        daysCount: 1,
        reason: "Recovering from seasonal flu",
        status: "APPROVED",
        reviewedById: adminId,
        reviewedAt: referenceDate,
        reviewNote: "Rest well!",
      },
    });
    await client.leaveBalance.update({
      where: { userId_leaveTypeId_year: { userId: danielId, leaveTypeId: slId, year } },
      data: { usedDays: { increment: 1 } },
    });

    // Pending leave from Maya (Employee) for Admin/Super Admin approval queue demo
    const mayaLeaveStart = safeOffset(4);
    const mayaLeaveEnd = safeOffset(5);
    await client.leaveRequest.create({
      data: {
        userId: mayaId,
        leaveTypeId: vlId,
        startDate: mayaLeaveStart,
        endDate: mayaLeaveEnd,
        daysCount: mayaLeaveStart === mayaLeaveEnd ? 1 : 2,
        reason: "Family out-of-town trip",
        status: "PENDING",
      },
    });

    // Pending leave from Liam
    const liamLeaveStart = safeOffset(6);
    await client.leaveRequest.create({
      data: {
        userId: liamId,
        leaveTypeId: elId,
        startDate: liamLeaveStart,
        endDate: liamLeaveStart,
        daysCount: 1,
        reason: "Home plumbing repair appointment",
        status: "PENDING",
      },
    });

    // Rejected historical leave for Sofia
    const sofiaPast = addDays(today, -5);
    if (Number(sofiaPast.slice(0, 4)) === year) {
      await client.leaveRequest.create({
        data: {
          userId: sofiaId,
          leaveTypeId: vlId,
          startDate: sofiaPast,
          endDate: sofiaPast,
          daysCount: 1,
          reason: "Last-minute personal errand",
          status: "REJECTED",
          reviewedById: adminId,
          reviewedAt: referenceDate,
          reviewNote: "Release sprint deployment day — please reschedule.",
        },
      });
    }

    // Seed initial AuditLog entry
    await client.auditLog.create({
      data: {
        actorId: superAdminId,
        action: "SYSTEM_SEEDED",
        entityType: "CompanySettings",
        entityId: "default",
        summary: "Initialized WorkPulse HRIS demo workspace and default company rules",
      },
    });
  }

  // 10. Seed Events & Announcements (idempotent + cover image backfill)
  const seededAnnouncements = [
    {
      title: "Year-End Town Hall & Team Awards",
      content:
        "Join us as we celebrate Q4 milestones, share our 2027 roadmap, and recognize top contributors across Engineering, Design, Operations, and Customer Success. Lunch and refreshments will be provided.",
      category: "EVENT",
      eventDate: addDays(today, 8),
      location: "Main Auditorium & Zoom Live",
      imageUrl: "/images/events/town-hall.svg",
      isPinned: true,
      isActive: true,
      createdById: superAdminId,
    },
    {
      title: "Holiday Work & Double Pay Reminder (Dec 24–31)",
      content:
        "Employees scheduled to work on Regular Holidays (Christmas Day Dec 25, Rizal Day Dec 30) automatically qualify for Double Pay (2x), and Special Non-Working Days (Dec 24, Dec 31) carry +30% premium pay. Check My Schedule for your plotted shifts.",
      category: "ANNOUNCEMENT",
      eventDate: null,
      location: null,
      imageUrl: "/images/events/holiday-calendar.jpg",
      isPinned: true,
      isActive: true,
      createdById: adminId,
    },
    {
      title: "Semi-Monthly Cutoff & Attendance Request Deadline",
      content:
        "Please submit any Change Attendance, Overtime, or Restday Work requests before the 15th and 30th of the month so approvals reflect automatically in your payslip.",
      category: "MEMO",
      eventDate: null,
      location: null,
      imageUrl: "/images/events/payroll-memo.jpg",
      isPinned: false,
      isActive: true,
      createdById: adminId,
    },
  ];
  const existingAnnouncements = await client.announcement.count();
  if (existingAnnouncements === 0) {
    await client.announcement.createMany({ data: seededAnnouncements });
  } else {
    for (const item of seededAnnouncements) {
      await client.announcement.updateMany({
        where: { title: item.title, imageUrl: null },
        data: { imageUrl: item.imageUrl },
      });
    }
  }

  // 11. Seed Sample Attendance Requests across types (idempotent)
  const existingAttReq = await client.attendanceRequest.count();
  if (existingAttReq === 0) {
    const nextWorkday = nextWeekday(today, 1);
    const nextShiftDay = nextWeekday(today, 2);
    await client.attendanceRequest.createMany({
      data: [
        {
          userId: mayaId,
          type: "OVERTIME",
          targetDate: d3,
          requestedStartTime: "18:00",
          requestedEndTime: "20:00",
          requestedHours: 2,
          reason: "Finalized Q4 product design handoff for engineering sprint",
          status: "PENDING",
        },
        {
          userId: liamId,
          type: "CHANGE_ATTENDANCE",
          targetDate: d2,
          requestedStartTime: "08:55",
          requestedEndTime: "18:05",
          reason: "Forgot to tap Clock Out after evening deployment sync",
          status: "PENDING",
        },
        {
          userId: sofiaId,
          type: "CHANGE_SHIFT",
          targetDate: nextShiftDay,
          requestedStartTime: "10:00",
          requestedEndTime: "19:00",
          reason: "Coordinating UI QA session with EU client stakeholders",
          status: "PENDING",
        },
        {
          userId: noahId,
          type: "DISPUTE",
          targetDate: nextWorkday,
          disputeCategory: "HOLIDAY_PAY",
          reason: "Verifying Special Non-Working Day premium credit from last cutoff",
          status: "PENDING",
        },
      ],
    });
  }

  // 12. Seed Realistic Published Semi-Monthly Payslips for Demo Accounts (idempotent)
  const existingPayslips = await client.payslip.count();
  if (existingPayslips === 0) {
    const prevMonthDt = new Date(Date.UTC(year, Number(today.slice(5, 7)) - 2, 1));
    const py = prevMonthDt.getUTCFullYear();
    const pm = String(prevMonthDt.getUTCMonth() + 1).padStart(2, "0");
    const lastDayPrevMonth = new Date(
      Date.UTC(py, prevMonthDt.getUTCMonth() + 1, 0)
    ).getUTCDate();

    const periods = [
      {
        start: `${py}-${pm}-01`,
        end: `${py}-${pm}-15`,
        payDate: `${py}-${pm}-15`,
      },
      {
        start: `${py}-${pm}-16`,
        end: `${py}-${pm}-${String(lastDayPrevMonth).padStart(2, "0")}`,
        payDate: `${py}-${pm}-${String(lastDayPrevMonth).padStart(2, "0")}`,
      },
    ];

    const demoPayslipUsers = [
      { id: superAdminId, salary: 110000, otHours: 0, lateMins: 0, regHol: 0, allowances: 4000 },
      { id: adminId, salary: 72000, otHours: 2, lateMins: 0, regHol: 0, allowances: 2500 },
      { id: mayaId, salary: 58000, otHours: 3, lateMins: 14, regHol: 1, allowances: 2000 },
      { id: liamId, salary: 68000, otHours: 4, lateMins: 0, regHol: 0, allowances: 2000 },
    ];

    const r2 = (n: number) => Math.round(n * 100) / 100;

    for (const u of demoPayslipUsers) {
      for (let i = 0; i < periods.length; i++) {
        const p = periods[i];
        const daily = u.salary / 22;
        const hourly = daily / 8;
        const minute = hourly / 60;
        const basicPay = r2(u.salary / 2);
        const otHrs = i === 1 ? u.otHours : 0;
        const overtimePay = r2(otHrs * hourly * 1.25);
        const regHolDays = i === 1 ? u.regHol : 0;
        const holidayPay = r2(regHolDays * daily);
        const allowances = u.allowances;
        const grossPay = r2(basicPay + overtimePay + holidayPay + allowances);

        const lateMins = i === 1 ? u.lateMins : 0;
        const lateDeduction = r2(lateMins * minute);
        const sssDeduction = r2((Math.min(u.salary, 30000) * 0.045) / 2);
        const philhealthDeduction = r2(
          (Math.min(Math.max(u.salary, 10000), 100000) * 0.025) / 2
        );
        const pagibigDeduction = 100;
        const monthlyTaxable = Math.max(
          0,
          u.salary - (sssDeduction * 2 + philhealthDeduction * 2 + 200)
        );
        let monthlyTax = 0;
        if (monthlyTaxable > 66667) {
          monthlyTax = 8541.8 + (monthlyTaxable - 66667) * 0.25;
        } else if (monthlyTaxable > 33333) {
          monthlyTax = 1875 + (monthlyTaxable - 33333) * 0.2;
        } else if (monthlyTaxable > 20833) {
          monthlyTax = (monthlyTaxable - 20833) * 0.15;
        }
        const taxDeduction = r2(monthlyTax / 2);
        const totalDeductions = r2(
          lateDeduction + sssDeduction + philhealthDeduction + pagibigDeduction + taxDeduction
        );
        const netPay = r2(Math.max(0, grossPay - totalDeductions));

        await client.payslip.upsert({
          where: {
            userId_periodStart_periodEnd: {
              userId: u.id,
              periodStart: p.start,
              periodEnd: p.end,
            },
          },
          update: {},
          create: {
            userId: u.id,
            periodStart: p.start,
            periodEnd: p.end,
            payDate: p.payDate,
            status: "PUBLISHED",
            monthlySalarySnapshot: u.salary,
            basicPay,
            overtimePay,
            holidayPay,
            restdayPay: 0,
            allowances,
            grossPay,
            daysWorked: 11,
            lateMinutes: lateMins,
            undertimeMinutes: 0,
            overtimeHours: otHrs,
            regularHolidayDays: regHolDays,
            specialHolidayDays: 0,
            restdayWorkedDays: 0,
            lateDeduction,
            undertimeDeduction: 0,
            sssDeduction,
            philhealthDeduction,
            pagibigDeduction,
            taxDeduction,
            otherDeductions: 0,
            totalDeductions,
            netPay,
            notes:
              regHolDays > 0
                ? "Includes Regular Holiday Double Pay (2x) and approved overtime."
                : "Regular semi-monthly payroll payout.",
            generatedById: superAdminId,
            publishedAt: referenceDate,
          },
        });
      }
    }
  }
}

const isMain =
  typeof process !== "undefined" &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const prisma = createPrismaClient();
  seedDatabase(prisma)
    .then(async () => {
      console.log("Seed completed successfully.");
      await prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error("Seed failed:", err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
