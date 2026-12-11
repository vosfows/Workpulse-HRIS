"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Eye, Pencil, Plus, ReceiptText, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import { PageBanner } from "@/components/ui/PageBanner";
import { useToast } from "@/components/ui/ToastProvider";
import { authFetch } from "@/lib/client-utils";
import { getInitials, getPastelAvatarClass } from "@/lib/avatar-utils";
import { GeneratePayslipModal } from "@/components/payslips/GeneratePayslipModal";
import {
  PayslipViewerModal,
  type PayslipItemDto,
} from "@/components/payslips/PayslipViewerModal";

function fmtMoney(n: number, sym: string): string {
  return `${sym}${n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function PayslipsPage() {
  const { toast } = useToast();
  const [role, setRole] = useState<string | null>(null);
  const [scope, setScope] = useState<"mine" | "team">("mine");
  const [refreshKey, setRefreshKey] = useState(0);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [payslips, setPayslips] = useState<PayslipItemDto[]>([]);
  const [employees, setEmployees] = useState<
    Array<{
      id: string;
      name: string;
      employeeCode: string;
      departmentName: string;
      canEdit: boolean;
    }>
  >([]);
  const [company, setCompany] = useState({
    companyName: "WorkPulse HRIS",
    brandColor: "#4F46E5",
    currencyCode: "PHP",
    currencySymbol: "₱",
  });
  const [loading, setLoading] = useState(true);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [editingDraft, setEditingDraft] = useState<PayslipItemDto | null>(null);
  const [viewing, setViewing] = useState<PayslipItemDto | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    authFetch("/api/auth/me", { cache: "no-store", signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) return;
        const mj = await res.json();
        const r: string = mj.user.role;
        const isMgr = r === "SUPER_ADMIN" || r === "ADMIN";
        setScope(isMgr ? "team" : "mine");
        setRole(r);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, []);

  useEffect(() => {
    if (!role) return;
    const ctrl = new AbortController();
    const isMgr = role === "SUPER_ADMIN" || role === "ADMIN";
    const params = new URLSearchParams({ scope });
    if (scope === "team" && statusFilter !== "ALL") {
      params.set("status", statusFilter);
    }

    setLoading(true);
    const requests: Promise<Response>[] = [
      authFetch(`/api/payslips?${params.toString()}`, {
        cache: "no-store",
        signal: ctrl.signal,
      }),
    ];
    if (isMgr) {
      requests.push(
        authFetch("/api/users?status=ACTIVE", {
          cache: "no-store",
          signal: ctrl.signal,
        })
      );
    }

    Promise.all(requests)
      .then(async ([payRes, usersRes]) => {
        if (ctrl.signal.aborted) return;
        if (payRes.ok) {
          const pj = await payRes.json();
          setPayslips(pj.payslips);
          if (pj.company) setCompany(pj.company);
        }
        if (usersRes?.ok) {
          const uj = await usersRes.json();
          setEmployees(uj.users);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });

    return () => ctrl.abort();
  }, [role, scope, statusFilter, refreshKey]);

  const reload = useCallback(async () => {
    setRefreshKey((k) => k + 1);
  }, []);

  const isManager = role === "SUPER_ADMIN" || role === "ADMIN";

  async function handlePublish(p: PayslipItemDto) {
    if (
      !window.confirm(
        `Publish ${p.employeeName}'s payslip (${p.periodStart} to ${p.periodEnd})? Published payslips become visible to the employee and immutable.`
      )
    ) {
      return;
    }
    const res = await authFetch(`/api/payslips/${p.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "PUBLISHED" }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Publish failed", "error");
      return;
    }
    toast("Payslip published");
    await reload();
  }

  async function handleDeleteDraft(p: PayslipItemDto) {
    if (!window.confirm(`Delete draft payslip for ${p.employeeName}?`)) return;
    const res = await authFetch(`/api/payslips/${p.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Delete failed", "error");
      return;
    }
    toast("Draft deleted");
    await reload();
  }

  return (
    <div className="space-y-6">
      <PageBanner
        tone="violet"
        icon={<ReceiptText className="h-5 w-5" />}
        title={isManager && scope === "team" ? "Team Payslips & Payroll" : "My Payslips"}
        subtitle={
          isManager
            ? "Auto-calculate semi-monthly payslips from attendance, approved OT, restday work, and PH holidays."
            : "View your published semi-monthly compensation statements and print or save as PDF."
        }
        action={
          isManager ? (
            <Button
              onClick={() => {
                setEditingDraft(null);
                setGenerateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Generate Payslip
            </Button>
          ) : undefined
        }
      />

      {isManager && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1.5 rounded-2xl border border-violet-200/70 bg-white/85 p-1 shadow-2xs backdrop-blur-sm">
            <button
              type="button"
              onClick={() => setScope("team")}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
                scope === "team"
                  ? "bg-violet-100 text-violet-950 ring-1 ring-inset ring-violet-200/80 shadow-2xs"
                  : "text-slate-600 hover:bg-violet-50/50 hover:text-slate-900"
              }`}
            >
              Team Payslips
            </button>
            <button
              type="button"
              onClick={() => setScope("mine")}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
                scope === "mine"
                  ? "bg-violet-100 text-violet-950 ring-1 ring-inset ring-violet-200/80 shadow-2xs"
                  : "text-slate-600 hover:bg-violet-50/50 hover:text-slate-900"
              }`}
            >
              My Payslips
            </button>
          </div>

          {scope === "team" && (
            <Select
              size="sm"
              value={statusFilter}
              onChange={setStatusFilter}
              ariaLabel="Filter payslip status"
              className="min-w-[140px]"
              options={[
                { value: "ALL", label: "All Statuses" },
                { value: "DRAFT", label: "Drafts" },
                { value: "PUBLISHED", label: "Published" },
              ]}
            />
          )}
        </div>
      )}

      <Card className="overflow-hidden animate-card-rise stagger-1">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
              <tr>
                {scope === "team" && <th className="px-5 py-3">Employee</th>}
                <th className="px-5 py-3">Pay Period</th>
                <th className="px-4 py-3">Pay Date</th>
                <th className="px-4 py-3 text-right">Gross Pay</th>
                <th className="px-4 py-3 text-right">Deductions</th>
                <th className="px-4 py-3 text-right">Net Pay</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payslips.map((p) => (
                <tr key={p.id} className="transition-colors hover:bg-violet-50/25">
                  {scope === "team" && (
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ring-1 ring-inset ${getPastelAvatarClass(
                            p.employeeName
                          )}`}
                        >
                          {getInitials(p.employeeName)}
                        </span>
                        <div>
                          <p className="font-medium text-slate-900">{p.employeeName}</p>
                          <p className="text-[11px] text-slate-400">
                            {p.departmentName} • {p.employeeCode}
                          </p>
                        </div>
                      </div>
                    </td>
                  )}
                  <td className="px-5 py-3.5 font-medium text-slate-800 tabular-nums whitespace-nowrap">
                    {p.periodStart} → {p.periodEnd}
                  </td>
                  <td className="px-4 py-3.5 text-slate-600 tabular-nums whitespace-nowrap">
                    {p.payDate}
                  </td>
                  <td className="px-4 py-3.5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                    {fmtMoney(p.grossPay, company.currencySymbol)}
                  </td>
                  <td className="px-4 py-3.5 text-right text-rose-700 tabular-nums whitespace-nowrap">
                    -{fmtMoney(p.totalDeductions, company.currencySymbol)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-bold text-slate-950 tabular-nums whitespace-nowrap">
                    {fmtMoney(p.netPay, company.currencySymbol)}
                  </td>
                  <td className="px-4 py-3.5">
                    <Badge tone={p.status === "PUBLISHED" ? "emerald" : "amber"}>
                      {p.status === "PUBLISHED" ? "Published" : "Draft"}
                    </Badge>
                  </td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setViewing(p)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View / Print
                      </Button>
                      {p.canManage && p.status === "DRAFT" && (
                        <>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setEditingDraft(p);
                              setGenerateOpen(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                          <Button size="sm" onClick={() => handlePublish(p)}>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Publish
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleDeleteDraft(p)}
                            className="!text-rose-600 hover:!bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && payslips.length === 0 && (
                <tr>
                  <td colSpan={scope === "team" ? 8 : 7}>
                    <EmptyState
                      icon={<ReceiptText className="h-5 w-5" />}
                      title="No payslips available yet"
                      description={
                        isManager && scope === "team"
                          ? "Click Generate Payslip above to calculate a semi-monthly payout from attendance logs."
                          : "Published payslips from HR will appear here."
                      }
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {isManager && (
        <GeneratePayslipModal
          open={generateOpen}
          onClose={() => {
            setGenerateOpen(false);
            setEditingDraft(null);
          }}
          employees={employees}
          currencySymbol={company.currencySymbol}
          editing={editingDraft}
          onSaved={reload}
        />
      )}

      <PayslipViewerModal
        open={viewing !== null}
        onClose={() => setViewing(null)}
        payslip={viewing}
        company={company}
      />
    </div>
  );
}
