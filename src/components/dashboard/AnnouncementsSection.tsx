"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  FileText,
  MapPin,
  Megaphone,
  PartyPopper,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Trash2,
} from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { authFetch } from "@/lib/client-utils";
import { getInitials, getPastelAvatarClass } from "@/lib/avatar-utils";
import {
  clampSlideIndex,
  getMaxSlideIndex,
  getSlidesPerView,
  stepSlideIndex,
  type SlidesPerView,
} from "@/lib/slider-utils";
import type { AnnouncementDto } from "@/lib/announcement-service";
import type { AnnouncementCategory } from "@/lib/constants";
import { AnnouncementFormModal } from "./AnnouncementFormModal";

function getCategoryStyle(category: AnnouncementCategory): {
  tone: BadgeTone;
  label: string;
  gradient: string;
  iconBg: string;
  Icon: React.ComponentType<{ className?: string }>;
} {
  if (category === "EVENT") {
    return {
      tone: "lavender",
      label: "Event",
      gradient: "from-indigo-100 via-purple-50 to-orange-100/80",
      iconBg: "bg-white/85 text-indigo-600",
      Icon: PartyPopper,
    };
  }
  if (category === "MEMO") {
    return {
      tone: "peach",
      label: "HR Memo",
      gradient: "from-emerald-100/80 via-teal-50 to-amber-100/75",
      iconBg: "bg-white/85 text-emerald-700",
      Icon: FileText,
    };
  }
  return {
    tone: "sky",
    label: "Announcement",
    gradient: "from-sky-100 via-indigo-50 to-rose-100/70",
    iconBg: "bg-white/85 text-sky-600",
    Icon: Megaphone,
  };
}

function CoverBanner({
  item,
  failed,
  onError,
  heightClass,
  hoverZoom = false,
}: {
  item: AnnouncementDto;
  failed: boolean;
  onError: () => void;
  heightClass: string;
  hoverZoom?: boolean;
}) {
  const style = getCategoryStyle(item.category);
  const CatIcon = style.Icon;
  const showImage = Boolean(item.imageUrl) && !failed;

  if (showImage && item.imageUrl) {
    return (
      <div className={`relative w-full overflow-hidden bg-slate-100 ${heightClass}`}>
        <img
          src={item.imageUrl}
          alt={item.title}
          onError={onError}
          className={`h-full w-full object-cover ${
            hoverZoom
              ? "transition-transform duration-500 ease-out group-hover:scale-105"
              : ""
          }`}
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-slate-950/15 to-transparent" />
      </div>
    );
  }

  return (
    <div
      className={`relative flex w-full items-center justify-center overflow-hidden bg-gradient-to-br ${style.gradient} ${heightClass}`}
    >
      <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-white/50 blur-xl" />
      <div className="pointer-events-none absolute -left-8 -bottom-8 h-24 w-24 rounded-full bg-white/40 blur-xl" />
      <div
        className={`relative flex h-12 w-12 items-center justify-center rounded-2xl shadow-xs ring-1 ring-white/80 ${style.iconBg} ${
          hoverZoom ? "transition-transform duration-300 group-hover:scale-110" : ""
        }`}
      >
        <CatIcon className="h-6 w-6" />
      </div>
    </div>
  );
}

export function AnnouncementsSection({ canManage }: { canManage: boolean }) {
  const { toast } = useToast();
  const [items, setItems] = useState<AnnouncementDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AnnouncementDto | null>(null);
  const [reading, setReading] = useState<AnnouncementDto | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Responsive slider state: 3 slides desktop/laptop (>=1024), 2 tablet (768-1023), 1 mobile (<768)
  const [slidesPerView, setSlidesPerView] = useState<SlidesPerView>(3);
  const [currentIndex, setCurrentIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    const syncViewport = () => {
      const nextSpv = getSlidesPerView(window.innerWidth);
      setSlidesPerView(nextSpv);
    };
    syncViewport();
    window.addEventListener("resize", syncViewport);
    return () => window.removeEventListener("resize", syncViewport);
  }, []);

  useEffect(() => {
    setCurrentIndex((prev) => clampSlideIndex(prev, items.length, slidesPerView));
  }, [items.length, slidesPerView]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch("/api/announcements?limit=12", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setItems(json.announcements);
        setFailedImages({});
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
    } else {
      const data = await res.json().catch(() => ({}));
      toast(data.error || "Could not update pin status", "error");
    }
  }

  async function handleArchive(item: AnnouncementDto) {
    if (!window.confirm(`Archive "${item.title}"?`)) return;
    const res = await authFetch(`/api/announcements/${item.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      toast("Post archived");
      if (reading?.id === item.id) setReading(null);
      await load();
    } else {
      const data = await res.json().catch(() => ({}));
      toast(data.error || "Could not archive post", "error");
    }
  }

  const markImageFailed = (id: string) => {
    setFailedImages((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  };

  const maxIndex = getMaxSlideIndex(items.length, slidesPerView);
  const safeIndex = clampSlideIndex(currentIndex, items.length, slidesPerView);
  const canPrev = safeIndex > 0;
  const canNext = safeIndex < maxIndex;

  const goPrev = () =>
    setCurrentIndex((prev) => stepSlideIndex(prev, -1, items.length, slidesPerView));
  const goNext = () =>
    setCurrentIndex((prev) => stepSlideIndex(prev, 1, items.length, slidesPerView));

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = touchStartX.current - endX;
    touchStartX.current = null;
    if (Math.abs(delta) < 40) return;
    if (delta > 0) goNext();
    else goPrev();
  };

  return (
    <>
      <Card className="overflow-hidden animate-card-rise stagger-1">
        <CardHeader
          icon={<Megaphone className="h-4 w-4" />}
          title="Events & Announcements"
          subtitle="Company celebrations, holiday reminders, and HR updates"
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
          <div className="grid gap-5 p-6 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-72 animate-pulse rounded-3xl border border-indigo-100/70 bg-gradient-to-b from-indigo-50/40 to-white"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Megaphone className="h-5 w-5" />}
            title="No events or announcements yet"
            description={
              canManage
                ? "Post company events with cover banners, holiday reminders, or HR memos for your team."
                : "Company events and HR memos will appear here."
            }
          />
        ) : (
          <div
            role="region"
            aria-roledescription="carousel"
            aria-label="Events and Announcements slider"
            className="relative px-4 py-5 sm:px-12 sm:py-6"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            {/* Left Side Arrow (Tablet / Laptop / Desktop) */}
            {items.length > 1 && (
              <button
                type="button"
                onClick={goPrev}
                disabled={!canPrev}
                aria-label="Previous announcement"
                className="hidden sm:flex absolute left-2.5 top-1/2 -translate-y-1/2 z-20 h-9 w-9 items-center justify-center rounded-full border border-indigo-200/80 bg-white/95 text-slate-700 shadow-md backdrop-blur-sm transition-all duration-150 hover:scale-105 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 active:scale-95 cursor-pointer disabled:opacity-35 disabled:hover:scale-100 disabled:hover:bg-white/95 disabled:hover:text-slate-700 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}

            {/* Right Side Arrow (Tablet / Laptop / Desktop) */}
            {items.length > 1 && (
              <button
                type="button"
                onClick={goNext}
                disabled={!canNext}
                aria-label="Next announcement"
                className="hidden sm:flex absolute right-2.5 top-1/2 -translate-y-1/2 z-20 h-9 w-9 items-center justify-center rounded-full border border-indigo-200/80 bg-white/95 text-slate-700 shadow-md backdrop-blur-sm transition-all duration-150 hover:scale-105 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 active:scale-95 cursor-pointer disabled:opacity-35 disabled:hover:scale-100 disabled:hover:bg-white/95 disabled:hover:text-slate-700 disabled:cursor-not-allowed"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}

            {/* Viewport Track */}
            <div className="overflow-hidden py-2 -my-2">
              <div
                className="flex -mx-2.5 transition-transform duration-300 ease-out motion-reduce:transition-none will-change-transform"
                style={{
                  transform: `translateX(-${(safeIndex * 100) / slidesPerView}%)`,
                }}
              >
                {items.map((item) => {
                  const style = getCategoryStyle(item.category);

                  return (
                    <div
                      key={item.id}
                      className="shrink-0 grow-0 basis-full md:basis-1/2 lg:basis-1/3 px-2.5"
                    >
                      <article
                        className={`group relative flex h-full flex-col overflow-hidden rounded-3xl border transition-all duration-200 hover:-translate-y-1 hover:shadow-[0_18px_36px_-18px_rgba(79,70,229,0.28)] focus-within:ring-2 focus-within:ring-[var(--brand-color)]/40 ${
                          item.isPinned
                            ? "border-indigo-200/85 bg-gradient-to-b from-indigo-50/25 via-white to-white"
                            : "border-slate-200/80 bg-white hover:border-indigo-200/80"
                        }`}
                      >
                        {/* Visual Cover Banner + Floating Pills */}
                        <div className="relative">
                          <CoverBanner
                            item={item}
                            failed={Boolean(failedImages[item.id])}
                            onError={() => markImageFailed(item.id)}
                            heightClass="h-40"
                            hoverZoom
                          />

                          {/* Top-left floating badges */}
                          <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
                            <Badge
                              tone={style.tone}
                              className="shadow-xs backdrop-blur-md bg-white/90"
                            >
                              {style.label}
                            </Badge>
                            {item.isPinned && (
                              <Badge
                                tone="indigo"
                                className="shadow-xs backdrop-blur-md bg-white/90"
                              >
                                <Pin className="h-2.5 w-2.5" />
                                Pinned
                              </Badge>
                            )}
                          </div>

                          {/* Top-right manager quick actions */}
                          {canManage && (
                            <div className="absolute right-2.5 top-2.5 z-20 flex items-center gap-1 rounded-xl bg-white/88 p-1 shadow-xs ring-1 ring-slate-200/70 backdrop-blur-md">
                              <button
                                type="button"
                                onClick={() => togglePin(item)}
                                title={item.isPinned ? "Unpin" : "Pin"}
                                className="rounded-lg p-1 text-slate-500 transition hover:bg-indigo-50 hover:text-indigo-600 cursor-pointer"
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
                                className="rounded-lg p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleArchive(item)}
                                title="Archive"
                                className="rounded-lg p-1 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Body */}
                        <div className="flex flex-1 flex-col justify-between p-4">
                          <div>
                            <h3 className="text-sm font-bold text-slate-900 leading-snug group-hover:text-indigo-700 transition-colors">
                              <button
                                type="button"
                                onClick={() => setReading(item)}
                                aria-label={`Read ${item.title}`}
                                className="text-left focus:outline-none cursor-pointer before:absolute before:inset-0 before:z-10 before:content-['']"
                              >
                                {item.title}
                              </button>
                            </h3>
                            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed whitespace-pre-line line-clamp-3">
                              {item.content}
                            </p>
                          </div>

                          <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                            {(item.eventDate || item.location) && (
                              <div className="flex flex-wrap gap-1.5 text-[11px]">
                                {item.eventDate && (
                                  <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700 tabular-nums">
                                    <Calendar className="h-3 w-3 shrink-0" />
                                    {item.eventDate}
                                  </span>
                                )}
                                {item.location && (
                                  <span className="inline-flex items-center gap-1 rounded-lg bg-orange-50 px-2 py-0.5 font-medium text-orange-800 max-w-full">
                                    <MapPin className="h-3 w-3 shrink-0" />
                                    <span className="truncate">{item.location}</span>
                                  </span>
                                )}
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold ring-1 ring-inset ${getPastelAvatarClass(
                                    item.createdByName
                                  )}`}
                                >
                                  {getInitials(item.createdByName)}
                                </span>
                                <p className="truncate text-[10px] text-slate-400">
                                  {item.createdByName} • {item.createdAt.slice(0, 10)}
                                </p>
                              </div>
                              <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-indigo-600 opacity-80 transition group-hover:opacity-100">
                                Read
                                <ArrowUpRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                              </span>
                            </div>
                          </div>
                        </div>
                      </article>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bottom Controls: Mobile Prev/Next Arrows + Clickable Dots */}
            {items.length > 1 && (
              <div
                className={`mt-4 flex items-center justify-center gap-3 ${
                  maxIndex === 0 ? "sm:hidden" : ""
                }`}
              >
                <button
                  type="button"
                  onClick={goPrev}
                  disabled={!canPrev}
                  aria-label="Previous announcement"
                  className="sm:hidden inline-flex h-8 w-8 items-center justify-center rounded-full border border-indigo-200/80 bg-white text-slate-700 shadow-2xs transition hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                {maxIndex > 0 && (
                  <div
                    className="flex items-center gap-1.5"
                    role="tablist"
                    aria-label="Slide position"
                  >
                    {Array.from({ length: maxIndex + 1 }, (_, idx) => {
                      const active = idx === safeIndex;
                      return (
                        <button
                          key={idx}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          aria-label={`Go to slide ${idx + 1}`}
                          onClick={() => setCurrentIndex(idx)}
                          className={`h-2 rounded-full transition-all duration-200 cursor-pointer ${
                            active
                              ? "w-6 bg-[var(--brand-color)]"
                              : "w-2 bg-indigo-200 hover:bg-indigo-300"
                          }`}
                        />
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  onClick={goNext}
                  disabled={!canNext}
                  aria-label="Next announcement"
                  className="sm:hidden inline-flex h-8 w-8 items-center justify-center rounded-full border border-indigo-200/80 bg-white text-slate-700 shadow-2xs transition hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </Card>

      <AnnouncementFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        editing={editing}
        onSaved={load}
      />

      {/* Event / Announcement Full Reader Modal */}
      <Modal
        open={reading !== null}
        onClose={() => setReading(null)}
        title={reading?.title ?? "Update"}
        description={
          reading
            ? `${getCategoryStyle(reading.category).label} • Posted ${reading.createdAt.slice(0, 10)}`
            : undefined
        }
        maxWidthClass="max-w-xl"
      >
        {reading && (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-2xl border border-slate-200/80">
              <CoverBanner
                item={reading}
                failed={Boolean(failedImages[reading.id])}
                onError={() => markImageFailed(reading.id)}
                heightClass="h-52 sm:h-60"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={getCategoryStyle(reading.category).tone}>
                {getCategoryStyle(reading.category).label}
              </Badge>
              {reading.isPinned && (
                <Badge tone="indigo">
                  <Pin className="h-2.5 w-2.5" />
                  Pinned
                </Badge>
              )}
              {reading.eventDate && (
                <Badge tone="lavender" className="tabular-nums">
                  <Calendar className="h-3 w-3" />
                  {reading.eventDate}
                </Badge>
              )}
              {reading.location && (
                <Badge tone="peach">
                  <MapPin className="h-3 w-3" />
                  {reading.location}
                </Badge>
              )}
            </div>

            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
              {reading.content}
            </p>

            <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <div className="flex items-center gap-2.5">
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ring-1 ring-inset ${getPastelAvatarClass(
                    reading.createdByName
                  )}`}
                >
                  {getInitials(reading.createdByName)}
                </span>
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    {reading.createdByName}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Posted on {reading.createdAt.slice(0, 10)}
                  </p>
                </div>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setReading(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
