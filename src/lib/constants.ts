import { z } from "zod";

export const ROLES = ["SUPER_ADMIN", "ADMIN", "EMPLOYEE"] as const;
export type Role = (typeof ROLES)[number];
export const RoleSchema = z.enum(ROLES);

export const ATTENDANCE_STATUSES = [
  "CLOCKED_IN",
  "COMPLETED",
  "MISSED_CLOCK_OUT",
] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const DTR_DISPLAY_STATUSES = [
  "CLOCKED_IN",
  "COMPLETED",
  "MISSED_CLOCK_OUT",
  "ON_LEAVE",
  "NOT_CLOCKED_IN",
  "ABSENT",
] as const;
export type DtrDisplayStatus = (typeof DTR_DISPLAY_STATUSES)[number];

export const LEAVE_STATUSES = [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

export const ANNOUNCEMENT_CATEGORIES = [
  "ANNOUNCEMENT",
  "EVENT",
  "MEMO",
] as const;
export type AnnouncementCategory = (typeof ANNOUNCEMENT_CATEGORIES)[number];
export const AnnouncementCategorySchema = z.enum(ANNOUNCEMENT_CATEGORIES);

export const MAX_ANNOUNCEMENT_IMAGE_DATA_URI_LENGTH = 500_000;

export const ANNOUNCEMENT_COVER_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  category: AnnouncementCategory;
  url: string;
}> = [
  {
    id: "town-hall",
    label: "Town Hall & Awards",
    category: "EVENT",
    url: "/images/events/town-hall.svg",
  },
  {
    id: "holiday-calendar",
    label: "Holiday Calendar",
    category: "ANNOUNCEMENT",
    url: "/images/events/holiday-calendar.jpg",
  },
  {
    id: "payroll-memo",
    label: "Payroll & Cutoff",
    category: "MEMO",
    url: "/images/events/payroll-memo.jpg",
  },
  {
    id: "team-wellness",
    label: "Team Wellness",
    category: "EVENT",
    url: "/images/events/team-wellness.svg",
  },
  {
    id: "office-announcement",
    label: "Company Update",
    category: "ANNOUNCEMENT",
    url: "/images/events/office-announcement.svg",
  },
] as const;

export const ATTENDANCE_REQUEST_TYPES = [
  "CHANGE_ATTENDANCE",
  "CHANGE_SHIFT",
  "OVERTIME",
  "RESTDAY_WORK",
  "DISPUTE",
] as const;
export type AttendanceRequestType = (typeof ATTENDANCE_REQUEST_TYPES)[number];
export const AttendanceRequestTypeSchema = z.enum(ATTENDANCE_REQUEST_TYPES);

export const DISPUTE_CATEGORIES = [
  "MISSING_PUNCH",
  "LATE_UNDERTIME",
  "HOLIDAY_PAY",
  "OVERTIME_PAY",
  "PAYSLIP_DEDUCTION",
  "OTHER",
] as const;
export type DisputeCategory = (typeof DISPUTE_CATEGORIES)[number];
export const DisputeCategorySchema = z.enum(DISPUTE_CATEGORIES);

export const PAYSLIP_STATUSES = ["DRAFT", "PUBLISHED"] as const;
export type PayslipStatus = (typeof PAYSLIP_STATUSES)[number];

export const DEFAULT_COMPANY_SETTINGS = {
  id: "default",
  companyName: "WorkPulse HRIS",
  brandColor: "#4F46E5",
  timezone: "Asia/Manila",
  lateGraceMinutes: 0,
  undertimeCutoffOffsetMinutes: 0,
  defaultWorkDays: "1,2,3,4,5",
  currencyCode: "PHP",
  currencySymbol: "₱",
  showPhHolidays: true,
} as const;

export const MAX_DTR_RANGE_DAYS = 90;
export const EARLY_CLOCK_IN_WINDOW_HOURS = 2;
export const STALE_CLOCK_IN_HOURS_AFTER_SHIFT_END = 12;

export const DEMO_ACCOUNTS = [
  {
    role: "SUPER_ADMIN" as Role,
    label: "Super Admin",
    name: "Elena Vance",
    title: "VP of People & Operations",
    email: "superadmin@company.com",
    password: "Password123!",
  },
  {
    role: "ADMIN" as Role,
    label: "HR Admin",
    name: "Marcus Rivera",
    title: "HR Manager",
    email: "admin@company.com",
    password: "Password123!",
  },
  {
    role: "EMPLOYEE" as Role,
    label: "Employee",
    name: "Maya Santos",
    title: "Product Designer",
    email: "employee@company.com",
    password: "Password123!",
  },
] as const;
