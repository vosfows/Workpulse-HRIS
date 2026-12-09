"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  MapPin,
  Megaphone,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Trash2,
} from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/ToastProvider";
import { authFetch } from "@/lib/client-utils";
import type { AnnouncementDto } from "@/lib/announcement-service";
import { AnnouncementFormModal } from "./AnnouncementFormModal";

export function AnnouncementsSection({ canManage }: { canManage: boolean }) {
  const { toast } = useToast();
  const [items, setItems] = useState<AnnouncementDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AnnouncementDto | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch("/api/announcements?limit=12", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setItems(json.announcements);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function togglePin(item: AnnouncementDto) {
    const res = await authFetch(`/api/announcements/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isPinned: !item.isPinned }),
    });
    if (res.ok) {
      toast(item.isPinned ? "Unpinned post" : "Pinned to top");
      await load();
    }
  }

  async function handleArchive(item: AnnouncementDto) {
    if (!window.confirm(`Archive "${item.title}"?`)) return;
    const res = await authFetch(`/api/announcements/${item.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      toast("Post archived");
      await load();
    }
  }

  return (
    <>
      <Card>
        <CardHeader
          title="Events & Announcements"
          subtitle="Company updates, upcoming events, and HR memos"
          action={
            canManage ? (
              <Button
                size="sm"
                onClick={() => {
                  setEditing(null);
                  setModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Post Update
              </Button>
            ) : undefined
          }
        />

        {loading && items.length === 0 ? (
          <div className="p-6 text-sm text-slate-400">Loading announcements...</div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Megaphone className="h-5 w-5" />}
            title="No events or announcements yet"
            description={
              canManage
                ? "Post company events, policy updates, or cutoff memos for your team."
                : "Company events and HR memos will appear here."
            }
          />
        ) : (
          <div className="grid gap-4 p-6 md:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => {
              const tone =
                item.category === "EVENT"
                  ? "indigo"
                  : item.category === "MEMO"
                    ? "amber"
                    : "sky";
              const catLabel =
                item.category === "EVENT"
                  ? "Event"
                  : item.category === "MEMO"
                    ? "HR Memo"
                    : "Announcement";

              return (
                <div
                  key={item.id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                    item.isPinned
                      ? "border-indigo-200/90 bg-indigo-50/25"
                      : "border-slate-200/80 bg-white"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={tone}>{catLabel}</Badge>
                        {item.isPinned && (
                          <Badge tone="violet">
                            <Pin className="h-2.5 w-2.5" />
                            Pinned
                          </Badge>
                        )}
                      </div>
                      {canManage && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => togglePin(item)}
                            title={item.isPinned ? "Unpin" : "Pin"}
                            className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-indigo-600 cursor-pointer"
                          >
                            {item.isPinned ? (
                              <PinOff className="h-3.5 w-3.5" />
                            ) : (
                              <Pin className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(item);
                              setModalOpen(true);
                            }}
                            title="Edit"
                            className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleArchive(item)}
                            title="Archive"
                            className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <h3 className="mt-2.5 text-sm font-semibold text-slate-900 leading-snug">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-600 leading-relaxed whitespace-pre-line line-clamp-4">
                      {item.content}
                    </p>
                  </div>

                  <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                    {item.eventDate && (
                      <div className="flex items-center gap-1.5 font-medium text-indigo-700 tabular-nums">
                        <Calendar className="h-3.5 w-3.5 shrink-0" />
                        <span>Event Date: {item.eventDate}</span>
                      </div>
                    )}
                    {item.location && (
                      <div className="flex items-center gap-1.5 text-slate-500">
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{item.location}</span>
                      </div>
                    )}
                    <p className="text-[10px] text-slate-400">
                      Posted by {item.createdByName} • {item.createdAt.slice(0, 10)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <AnnouncementFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        editing={editing}
        onSaved={load}
      />
    </>
  );
}
