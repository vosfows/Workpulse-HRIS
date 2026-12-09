import React from "react";
import { Badge, type BadgeTone } from "./Badge";

const STATUS_MAP: Record<string, { label: string; tone: BadgeTone }> = {
  CLOCKED_IN: { label: "Clocked In", tone: "indigo" },
  COMPLETED: { label: "Completed", tone: "emerald" },
  MISSED_CLOCK_OUT: { label: "Missed Clock-Out", tone: "amber" },
  ON_LEAVE: { label: "On Leave", tone: "sky" },
  NOT_CLOCKED_IN: { label: "Not Clocked In", tone: "slate" },
  ABSENT: { label: "Absent", tone: "rose" },
  PENDING: { label: "Pending", tone: "amber" },
  APPROVED: { label: "Approved", tone: "emerald" },
  REJECTED: { label: "Rejected", tone: "rose" },
  CANCELLED: { label: "Cancelled", tone: "slate" },
  SUPER_ADMIN: { label: "Super Admin", tone: "violet" },
  ADMIN: { label: "Admin", tone: "indigo" },
  EMPLOYEE: { label: "Employee", tone: "slate" },
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const mapped = STATUS_MAP[status] ?? { label: status, tone: "slate" as BadgeTone };
  return <Badge tone={mapped.tone}>{label ?? mapped.label}</Badge>;
}
