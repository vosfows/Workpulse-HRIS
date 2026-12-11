"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, ImagePlus, Link2, Sparkles, Upload, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/ToastProvider";
import { authFetch } from "@/lib/client-utils";
import {
  ANNOUNCEMENT_COVER_PRESETS,
  type AnnouncementCategory,
} from "@/lib/constants";
import type { AnnouncementDto } from "@/lib/announcement-service";
import { compressImageFileToDataUri } from "@/lib/image-upload";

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
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState<AnnouncementCategory>("ANNOUNCEMENT");
  const [eventDate, setEventDate] = useState("");
  const [location, setLocation] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [customUrlInput, setCustomUrlInput] = useState("");
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [previewBroken, setPreviewBroken] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPreviewBroken(false);
    if (editing) {
      setTitle(editing.title);
      setContent(editing.content);
      setCategory(editing.category);
      setEventDate(editing.eventDate ?? "");
      setLocation(editing.location ?? "");
      setImageUrl(editing.imageUrl ?? "");
      const isRemote = Boolean(editing.imageUrl && editing.imageUrl.startsWith("https://"));
      setCustomUrlInput(isRemote ? editing.imageUrl ?? "" : "");
      setShowUrlInput(isRemote);
      setIsPinned(editing.isPinned);
    } else {
      setTitle("");
      setContent("");
      setCategory("ANNOUNCEMENT");
      setEventDate("");
      setLocation("");
      setImageUrl(ANNOUNCEMENT_COVER_PRESETS[4]?.url ?? "");
      setCustomUrlInput("");
      setShowUrlInput(false);
      setIsPinned(false);
    }
  }, [open, editing]);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      const dataUri = await compressImageFileToDataUri(file);
      setImageUrl(dataUri);
      setCustomUrlInput("");
      setPreviewBroken(false);
      setShowUrlInput(false);
      toast("Cover image ready!");
    } catch (err) {
      toast(
        err instanceof Error ? err.message : "Could not process image",
        "error"
      );
    } finally {
      setUploading(false);
    }
  }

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
        imageUrl: imageUrl.trim() || null,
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
      maxWidthClass="max-w-xl"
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
              Event Date{" "}
              {category === "EVENT" ? (
                <span className="text-rose-500">*</span>
              ) : (
                "(optional)"
              )}
            </label>
            <input
              type="date"
              required={category === "EVENT"}
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[var(--brand-color)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-color)]/15"
            />
          </div>
        </div>

        {/* Cover Image Section */}
        <div className="space-y-2.5 rounded-2xl border border-indigo-100/80 bg-gradient-to-br from-indigo-50/35 via-white to-orange-50/25 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <ImagePlus className="h-3.5 w-3.5 text-indigo-500" />
              Cover Image
            </label>
            <div className="flex items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileSelect}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200/80 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-50 cursor-pointer disabled:opacity-50"
              >
                <Upload className="h-3 w-3" />
                {uploading ? "Optimizing..." : "Upload Photo"}
              </button>
              <button
                type="button"
                onClick={() => setShowUrlInput((s) => !s)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  showUrlInput
                    ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Link2 className="h-3 w-3" />
                HTTPS URL
              </button>
              {imageUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setImageUrl("");
                    setCustomUrlInput("");
                    setPreviewBroken(false);
                  }}
                  title="Remove cover image"
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200/80 bg-white px-2 py-1 text-[11px] font-medium text-rose-600 transition hover:bg-rose-50 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Live Preview */}
          {imageUrl && (
            <div className="relative h-28 w-full overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50">
              {!previewBroken ? (
                <img
                  src={imageUrl}
                  alt="Selected cover preview"
                  onError={() => setPreviewBroken(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center gap-2 bg-gradient-to-r from-indigo-50 via-purple-50 to-orange-50 text-xs text-slate-500">
                  <Sparkles className="h-4 w-4 text-indigo-400" />
                  Preview unavailable — card will show a pastel gradient fallback
                </div>
              )}
            </div>
          )}

          {/* Optional HTTPS URL Input */}
          {showUrlInput && (
            <input
              type="text"
              inputMode="url"
              maxLength={500}
              value={customUrlInput}
              onChange={(e) => {
                const next = e.target.value;
                setCustomUrlInput(next);
                if (next.trim()) {
                  setImageUrl(next);
                } else if (imageUrl.startsWith("https://") || !imageUrl.startsWith("/images/")) {
                  setImageUrl("");
                }
                setPreviewBroken(false);
              }}
              placeholder="https://images.example.com/company-event.jpg"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[var(--brand-color)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-color)]/15"
            />
          )}

          {/* Curated Pastel Preset Gallery */}
          <div>
            <p className="mb-1.5 text-[11px] font-medium text-slate-500">
              Or pick a built-in pastel banner:
            </p>
            <div className="grid grid-cols-5 gap-2">
              {ANNOUNCEMENT_COVER_PRESETS.map((preset) => {
                const selected = imageUrl === preset.url;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setImageUrl(preset.url);
                      setCustomUrlInput("");
                      setPreviewBroken(false);
                      setShowUrlInput(false);
                    }}
                    title={preset.label}
                    className={`group relative overflow-hidden rounded-xl border text-left transition-all cursor-pointer ${
                      selected
                        ? "border-[var(--brand-color)] ring-2 ring-[var(--brand-color)]/30 shadow-xs"
                        : "border-slate-200/90 hover:border-indigo-300"
                    }`}
                  >
                    <img
                      src={preset.url}
                      alt={preset.label}
                      className="h-12 w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <span className="block truncate bg-white/95 px-1.5 py-0.5 text-[9px] font-semibold text-slate-600">
                      {preset.label}
                    </span>
                    {selected && (
                      <span
                        className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full text-white shadow-xs"
                        style={{ backgroundColor: "var(--brand-color)" }}
                      >
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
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
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-[var(--brand-color)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-color)]/15"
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
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-[var(--brand-color)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-color)]/15"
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
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-[var(--brand-color)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-color)]/15"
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
          <Button type="submit" loading={busy} disabled={uploading}>
            {editing ? "Save Changes" : "Publish"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
