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

export const DEFAULT_COMPANY_SETTINGS = {
  id: "default",
  companyName: "WorkPulse HRIS",
  brandColor: "#4F46E5",
  timezone: "Asia/Manila",
  lateGraceMinutes: 0,
  undertimeCutoffOffsetMinutes: 0,
  defaultWorkDays: "1,2,3,4,5",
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
