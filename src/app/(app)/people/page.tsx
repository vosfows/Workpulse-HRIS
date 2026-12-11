"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search, Users } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import { PageBanner } from "@/components/ui/PageBanner";
import { UserFormModal, type UserRowDto } from "@/components/people/UserFormModal";
import { EmployeeDetailDrawer } from "@/components/people/EmployeeDetailDrawer";
import { authFetch } from "@/lib/client-utils";
import { getInitials, getPastelAvatarClass } from "@/lib/avatar-utils";
import type { Role } from "@/lib/constants";

export default function PeoplePage() {
  const router = useRouter();
  const [actorRole, setActorRole] = useState<Role>("ADMIN");
  const [users, setUsers] = useState<UserRowDto[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [search, setSearch] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ACTIVE");
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRowDto | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const meRes = await authFetch("/api/auth/me", { cache: "no-store" });
      if (meRes.ok) {
        const mj = await meRes.json();
        if (mj.user.role === "EMPLOYEE") {
          router.replace("/dashboard");
          return;
        }
        setActorRole(mj.user.role);
      }

      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (departmentId) params.set("departmentId", departmentId);
      if (roleFilter !== "ALL") params.set("role", roleFilter);
      if (statusFilter !== "ALL") params.set("status", statusFilter);

      const [usersRes, deptRes] = await Promise.all([
        authFetch(`/api/users?${params.toString()}`, { cache: "no-store" }),
        authFetch("/api/departments", { cache: "no-store" }),
      ]);
      if (usersRes.ok) {
        const uj = await usersRes.json();
        setUsers(uj.users);
      }
      if (deptRes.ok) {
        const dj = await deptRes.json();
        setDepartments(dj.departments);
      }
    } finally {
      setLoading(false);
    }
  }, [router, search, departmentId, roleFilter, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <PageBanner
        tone="rose"
        icon={<Users className="h-5 w-5" />}
        title={actorRole === "SUPER_ADMIN" ? "People Directory" : "Employee Directory"}
        subtitle="Manage team profiles, roles, departments, leave balances, and monthly compensation."
        action={
          <Button
            onClick={() => {
              setEditingUser(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            {actorRole === "SUPER_ADMIN" ? "Add User" : "Add Employee"}
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative min-w-[200px] max-w-xs flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, code..."
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm focus:border-[var(--brand-color)] focus:outline-none"
            />
          </div>
          <Select
            size="sm"
            value={departmentId}
            onChange={setDepartmentId}
            ariaLabel="Filter by department"
            className="min-w-[170px]"
            options={[
              { value: "", label: "All Departments" },
              ...departments.map((d) => ({ value: d.id, label: d.name })),
            ]}
          />
          <Select
            size="sm"
            value={roleFilter}
            onChange={setRoleFilter}
            ariaLabel="Filter by role"
            className="min-w-[140px]"
            options={[
              { value: "ALL", label: "All Roles" },
              { value: "SUPER_ADMIN", label: "Super Admin" },
              { value: "ADMIN", label: "Admin" },
              { value: "EMPLOYEE", label: "Employee" },
            ]}
          />
          <Select
            size="sm"
            value={statusFilter}
            onChange={setStatusFilter}
            ariaLabel="Filter by status"
            className="min-w-[140px]"
            options={[
              { value: "ACTIVE", label: "Active Only" },
              { value: "ALL", label: "All Statuses" },
              { value: "INACTIVE", label: "Inactive Only" },
            ]}
          />
        </div>
      </div>

      <Card className="overflow-hidden animate-card-rise stagger-1">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-5 py-3">Name & Email</th>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Job Title</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr
                  key={u.id}
                  onClick={() => setSelectedUserId(u.id)}
                  className="transition-colors hover:bg-rose-50/30 cursor-pointer"
                >
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ring-1 ring-inset ${getPastelAvatarClass(
                          u.name
                        )}`}
                      >
                        {getInitials(u.name)}
                      </span>
                      <div>
                        <p className="font-medium text-slate-900">{u.name}</p>
                        <p className="text-xs text-slate-400">{u.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-xs font-medium text-slate-600 tabular-nums">
                    {u.employeeCode}
                  </td>
                  <td className="px-4 py-3.5 text-slate-600">{u.departmentName}</td>
                  <td className="px-4 py-3.5 text-slate-600">{u.jobTitle}</td>
                  <td className="px-4 py-3.5">
                    <StatusBadge status={u.role} />
                  </td>
                  <td className="px-5 py-3.5">
                    <Badge tone={u.isActive ? "emerald" : "rose"}>
                      {u.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </td>
                </tr>
              ))}
              {!loading && users.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      title="No people match your filters"
                      description="Adjust your search or add a new team member."
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <UserFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        actorRole={actorRole}
        editingUser={editingUser}
        departments={departments}
        onSaved={load}
      />

      <EmployeeDetailDrawer
        userId={selectedUserId}
        onClose={() => setSelectedUserId(null)}
        onEditUser={(u) => {
          setEditingUser(u);
          setFormOpen(true);
        }}
        onMutated={load}
      />
    </div>
  );
}
