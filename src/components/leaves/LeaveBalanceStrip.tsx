"use client";

import React from "react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import type { LeaveBalanceView } from "@/lib/leave-service";

export function LeaveBalanceStrip({ balances }: { balances: LeaveBalanceView[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {balances.map((b) => (
        <Card key={b.id} className="p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700 truncate">
              {b.leaveTypeName}
            </span>
            <Badge tone={b.isPaid ? "indigo" : "slate"}>{b.code}</Badge>
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-slate-950 tabular-nums">
              {b.availableDays === null ? "∞" : b.availableDays}
            </span>
            <span className="text-xs text-slate-400">
              {b.availableDays === null ? "unpaid days" : "days available"}
            </span>
          </div>
          <div className="mt-2.5 flex items-center gap-3 text-[11px] text-slate-500 tabular-nums">
            <span>Used: {b.usedDays}d</span>
            {b.pendingDays > 0 && (
              <span className="text-amber-700 font-medium">
                Pending: {b.pendingDays}d
              </span>
            )}
            {b.availableDays !== null && (
              <span className="ml-auto text-slate-400">Total: {b.allocatedDays}d</span>
            )}
          </div>
        </Card>
      ))}
    </div>
  );
}
