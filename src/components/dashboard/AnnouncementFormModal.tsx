"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/ToastProvider";
import { authFetch } from "@/lib/client-utils";
import type { AnnouncementCategory } from "@/lib/constants";
import type { AnnouncementDto } from "@/lib/announcement-service";

interface AnnouncementFormModalProps {
  open: boolean;
  onClose: () => void;
  editing: AnnouncementDto | null;
  onSaved: () => Promise<void>;
}

export function AnnouncementFormModal({
  open,
  onClose,
  editing,
  onSaved,
}: AnnouncementFormModalProps) {
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState<AnnouncementCategory>("ANNOUNCEMENT");
  const [eventDate, setEventDate] = useState("");
  const [location, setLocation] = useState("");
  const [isPinned, setIsPinned] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setTitle(editing.title);
      setContent(editing.content);
      setCategory(editing.category);
      setEventDate(editing.eventDate ?? "");
      setLocation(editing.location ?? "");
      setIsPinned(editing.isPinned);
    } else {
      setTitle("");
      setContent("");
      setCategory("ANNOUNCEMENT");
      setEventDate("");
      setLocation("");
      setIsPinned(false);
    }
  }, [open, editing]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        title,
        content,
        category,
        eventDate: eventDate || null,
        location: location || null,
        isPinned,
      };
      const res = editing
        ? await authFetch(`/api/announcements/${editing.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await authFetch("/api/announcements", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save post");
      toast(editing ? "Post updated" : "Published to Events & Announcements");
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
      title={editing ? "Edit Event / Announcement" : "Post Event or Announcement"}
      description="Visible to all employees right on their Dashboard."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Category
            </label>
            <Select
              value={category}
              onChange={(v) => setCategory(v as AnnouncementCategory)}
              className="w-full"
              options={[
                { value: "ANNOUNCEMENT", label: "Announcement" },
                { value: "EVENT", label: "Company Event" },
                { value: "MEMO", label: "HR Memo" },
              ]}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Event Date {category === "EVENT" ? <span className="text-rose-500">*</span> : "(optional)"}
            </label>
            <input
              type="date"
              required={category === "EVENT"}
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Title <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            required
            minLength={3}
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Year-End Town Hall & Awards"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
          />
        </div>

        {category === "EVENT" && (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Location / Link (optional)
            </label>
            <input
              type="text"
              maxLength={120}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g., Main Conference Hall & Zoom"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Message <span className="text-rose-500">*</span>
          </label>
          <textarea
            rows={4}
            required
            minLength={3}
            maxLength={1500}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Write the details employees should know..."
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
          />
        </div>

        <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={isPinned}
            onChange={(e) => setIsPinned(e.target.checked)}
            className="rounded border-slate-300"
          />
          Pin to top of Events & Announcements
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {editing ? "Save Changes" : "Publish"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
