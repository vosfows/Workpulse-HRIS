"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import type { Role } from "@/lib/constants";

export type UserRowDto = {
  id: string;
  employeeCode: string;
  name: string;
  email: string;
  role: Role;
  jobTitle: string;
  departmentId: string | null;
  departmentName: string;
  hireDate: string;
  isActive: boolean;
  canEdit: boolean;
};

interface UserFormModalProps {
  open: boolean;
  onClose: () => void;
  actorRole: Role;
  editingUser: UserRowDto | null;
  departments: Array<{ id: string; name: string }>;
  onSaved: () => Promise<void>;
}

export function UserFormModal({
  open,
  onClose,
  actorRole,
  editingUser,
  departments,
  onSaved,
}: UserFormModalProps) {
  const { toast } = useToast();
  const [employeeCode, setEmployeeCode] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("EMPLOYEE");
  const [jobTitle, setJobTitle] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [hireDate, setHireDate] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingUser) {
      setEmployeeCode(editingUser.employeeCode);
      setName(editingUser.name);
      setEmail(editingUser.email);
      setPassword("");
      setRole(editingUser.role);
      setJobTitle(editingUser.jobTitle);
      setDepartmentId(editingUser.departmentId ?? "");
      setHireDate(editingUser.hireDate.slice(0, 10));
    } else {
      setEmployeeCode(`EMP-${Math.floor(100 + Math.random() * 900)}`);
      setName("");
      setEmail("");
      setPassword("Password123!");
      setRole("EMPLOYEE");
      setJobTitle("");
      setDepartmentId(departments[0]?.id ?? "");
      setHireDate(new Date().toISOString().slice(0, 10));
    }
  }, [open, editingUser, departments]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        employeeCode,
        name,
        email,
        role,
        jobTitle,
        departmentId: departmentId || null,
        hireDate: hireDate ? `${hireDate}T00:00:00.000Z` : undefined,
        ...(password ? { password } : {}),
      };

      const res = editingUser
        ? await fetch(`/api/users/${editingUser.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await fetch("/api/users", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...payload, password }),
          });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save user");
      toast(editingUser ? "Account updated" : "Account created with leave balances initialized");
      await onSaved();
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Save failed", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingUser ? `Edit ${editingUser.name}` : "Add Team Member"}
      description={
        editingUser
          ? "Update profile details or reset their password."
          : "Creates the user account and initializes current-year leave balances."
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Employee Code
            </label>
            <input
              type="text"
              required
              value={employeeCode}
              onChange={(e) => setEmployeeCode(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm uppercase"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Role
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              disabled={actorRole !== "SUPER_ADMIN"}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm disabled:bg-slate-50"
            >
              <option value="EMPLOYEE">Employee</option>
              {actorRole === "SUPER_ADMIN" && <option value="ADMIN">Admin</option>}
              {actorRole === "SUPER_ADMIN" && (
                <option value="SUPER_ADMIN">Super Admin</option>
              )}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Full Name
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Jane Doe"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Work Email
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="jane@company.com"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Job Title
            </label>
            <input
              type="text"
              required
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="Software Engineer"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Department
            </label>
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="">Unassigned</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Hire Date
            </label>
            <input
              type="date"
              value={hireDate}
              onChange={(e) => setHireDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {editingUser ? "Reset Password (optional)" : "Temporary Password"}
            </label>
            <input
              type="password"
              required={!editingUser}
              minLength={editingUser ? undefined : 8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={editingUser ? "Leave blank to keep" : "Min 8 chars"}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {editingUser ? "Save Changes" : "Create Account"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
