"use client";

import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import type { ShiftTemplateDto } from "./PlotShiftModal";

export function ShiftTemplatesDrawer({
  open,
  onClose,
  templates,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  templates: ShiftTemplateDto[];
  onChanged: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("18:00");
  const [color, setColor] = useState("#4F46E5");
  const [busy, setBusy] = useState(false);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/shift-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, startTime, endTime, color }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add template");
      setName("");
      toast("Shift template created");
      await onChanged();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to create template", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(id: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/shift-templates/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to remove template");
      toast("Shift template archived");
      await onChanged();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error removing template", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Shift Templates"
      description="Reusable shift presets for faster schedule plotting."
    >
      <div className="space-y-5">
        <div className="space-y-2">
          {templates.map((t) => (
            <div
              key={t.id}
              className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5"
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: t.color }}
                />
                <div>
                  <p className="text-sm font-medium text-slate-900">{t.name}</p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {t.startTime} – {t.endTime}
                    {t.endTime <= t.startTime ? " (Overnight)" : ""}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleRemove(t.id)}
                disabled={busy}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                title="Archive template"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={handleAdd} className="space-y-3 border-t border-slate-100 pt-4">
          <p className="text-xs font-semibold text-slate-700">New Shift Template</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="e.g., Flex Core"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="h-9 w-12 rounded-lg border border-slate-200 cursor-pointer"
              />
              <span className="text-xs text-slate-500">Badge color</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
            />
            <input
              type="time"
              required
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" size="sm" loading={busy}>
              <Plus className="h-3.5 w-3.5" />
              Add Template
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
