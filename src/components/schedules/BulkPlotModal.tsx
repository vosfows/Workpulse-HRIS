"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import type { ShiftTemplateDto } from "./PlotShiftModal";

const WEEKDAYS = [
  { id: 1, label: "Mon" },
  { id: 2, label: "Tue" },
  { id: 3, label: "Wed" },
  { id: 4, label: "Thu" },
  { id: 5, label: "Fri" },
  { id: 6, label: "Sat" },
  { id: 7, label: "Sun" },
];

interface BulkPlotModalProps {
  open: boolean;
  onClose: () => void;
  defaultStartDate: string;
  defaultEndDate: string;
  employees: Array<{ id: string; name: string; departmentName: string; canEdit: boolean }>;
  departments: Array<{ id: string; name: string }>;
  templates: ShiftTemplateDto[];
  onSaved: () => Promise<void>;
}

export function BulkPlotModal({
  open,
  onClose,
  defaultStartDate,
  defaultEndDate,
  employees,
  departments,
  templates,
  onSaved,
}: BulkPlotModalProps) {
  const { toast } = useToast();
  const editableEmployees = employees.filter((e) => e.canEdit);

  const [targetMode, setTargetMode] = useState<"employees" | "department">("employees");
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [departmentId, setDepartmentId] = useState("");
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [endDate, setEndDate] = useState(defaultEndDate);
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("18:00");
  const [isRestDay, setIsRestDay] = useState(false);
  const [skipExisting, setSkipExisting] = useState(false);
  const [skipApprovedLeaves, setSkipApprovedLeaves] = useState(true);
  const [busy, setBusy] = useState(false);

  function toggleWeekday(id: number) {
    setWeekdays((prev) =>
      prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id].sort()
    );
  }

  function toggleUser(id: string) {
    setSelectedUserIds((prev) =>
      prev.includes(id) ? prev.filter((u) => u !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (targetMode === "employees" && selectedUserIds.length === 0) {
      toast("Select at least one employee", "error");
      return;
    }
    if (targetMode === "department" && !departmentId) {
      toast("Choose a department", "error");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/schedules/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(targetMode === "employees"
            ? { userIds: selectedUserIds }
            : { departmentId }),
          startDate,
          endDate,
          weekdays,
          startTime,
          endTime,
          isRestDay,
          skipExisting,
          skipApprovedLeaves,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Bulk plot failed");
      toast(
        `Plotted ${data.createdCount + data.updatedCount} shifts (${data.skippedCount} skipped)`
      );
      await onSaved();
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Bulk plot failed", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Bulk Plot Schedules"
      description="Assign a shift across multiple days and employees at once."
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex gap-2 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setTargetMode("employees")}
            className={`flex-1 rounded-lg py-1.5 text-xs font-medium cursor-pointer ${
              targetMode === "employees"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600"
            }`}
          >
            Select Employees
          </button>
          <button
            type="button"
            onClick={() => setTargetMode("department")}
            className={`flex-1 rounded-lg py-1.5 text-xs font-medium cursor-pointer ${
              targetMode === "department"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600"
            }`}
          >
            Entire Department
          </button>
        </div>

        {targetMode === "employees" ? (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-700">
                Employees ({selectedUserIds.length} selected)
              </label>
              <button
                type="button"
                onClick={() =>
                  setSelectedUserIds(
                    selectedUserIds.length === editableEmployees.length
                      ? []
                      : editableEmployees.map((e) => e.id)
                  )
                }
                className="text-xs font-medium text-indigo-600 hover:underline cursor-pointer"
              >
                {selectedUserIds.length === editableEmployees.length
                  ? "Clear all"
                  : "Select all"}
              </button>
            </div>
            <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
              {editableEmployees.map((emp) => (
                <label
                  key={emp.id}
                  className="flex items-center justify-between px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selectedUserIds.includes(emp.id)}
                      onChange={() => toggleUser(emp.id)}
                      className="rounded border-slate-300"
                    />
                    <span className="font-medium text-slate-800">{emp.name}</span>
                  </span>
                  <span className="text-slate-400">{emp.departmentName}</span>
                </label>
              ))}
            </div>
          </div>
        ) : (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Department
            </label>
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
            >
              <option value="">Choose department...</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Start Date
            </label>
            <input
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              End Date
            </label>
            <input
              type="date"
              required
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Days of Week
          </label>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAYS.map((d) => {
              const active = weekdays.includes(d.id);
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => toggleWeekday(d.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition cursor-pointer ${
                    active
                      ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={isRestDay}
            onChange={(e) => setIsRestDay(e.target.checked)}
          />
          Assign as Rest Days
        </label>

        {!isRestDay && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {templates.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setStartTime(t.startTime);
                    setEndTime(t.endTime);
                  }}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {t.name} ({t.startTime}–{t.endTime})
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Start Time
                </label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  End Time
                </label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-4 text-xs text-slate-600 pt-1">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={skipApprovedLeaves}
              onChange={(e) => setSkipApprovedLeaves(e.target.checked)}
            />
            Skip approved leaves
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={skipExisting}
              onChange={(e) => setSkipExisting(e.target.checked)}
            />
            Keep already plotted days
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Apply Schedules
          </Button>
        </div>
      </form>
    </Modal>
  );
}
