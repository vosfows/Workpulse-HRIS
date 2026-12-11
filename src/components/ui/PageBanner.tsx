import React from "react";

export type BannerTone = "lavender" | "mint" | "peach" | "sky" | "rose" | "violet";

const bannerStyles: Record<
  BannerTone,
  { wrap: string; iconBox: string; orb: string }
> = {
  lavender: {
    wrap: "border-indigo-200/60 bg-gradient-to-r from-indigo-50/85 via-white/95 to-violet-50/75",
    iconBox: "bg-indigo-100/90 text-indigo-600 ring-indigo-200/70",
    orb: "bg-indigo-200/40",
  },
  mint: {
    wrap: "border-emerald-200/60 bg-gradient-to-r from-emerald-50/85 via-white/95 to-teal-50/75",
    iconBox: "bg-emerald-100/90 text-emerald-700 ring-emerald-200/70",
    orb: "bg-emerald-200/40",
  },
  peach: {
    wrap: "border-amber-200/70 bg-gradient-to-r from-orange-50/85 via-white/95 to-amber-50/75",
    iconBox: "bg-amber-100/90 text-amber-700 ring-amber-200/70",
    orb: "bg-orange-200/40",
  },
  sky: {
    wrap: "border-sky-200/70 bg-gradient-to-r from-sky-50/85 via-white/95 to-indigo-50/70",
    iconBox: "bg-sky-100/90 text-sky-700 ring-sky-200/70",
    orb: "bg-sky-200/40",
  },
  rose: {
    wrap: "border-rose-200/70 bg-gradient-to-r from-rose-50/85 via-white/95 to-pink-50/75",
    iconBox: "bg-rose-100/90 text-rose-700 ring-rose-200/70",
    orb: "bg-rose-200/40",
  },
  violet: {
    wrap: "border-violet-200/70 bg-gradient-to-r from-violet-50/85 via-white/95 to-fuchsia-50/70",
    iconBox: "bg-violet-100/90 text-violet-700 ring-violet-200/70",
    orb: "bg-violet-200/40",
  },
};

export function PageBanner({
  icon,
  title,
  subtitle,
  tone = "lavender",
  badge,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  tone?: BannerTone;
  badge?: React.ReactNode;
  action?: React.ReactNode;
}) {
  const s = bannerStyles[tone];
  return (
    <div
      className={`relative overflow-hidden rounded-3xl border px-5 py-4 sm:px-6 sm:py-5 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)] animate-card-rise ${s.wrap}`}
    >
      <div
        className={`pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full blur-2xl ${s.orb}`}
      />
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ring-1 ring-inset shadow-2xs ${s.iconBox}`}
          >
            {icon}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900">
                {title}
              </h2>
              {badge}
            </div>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
              {subtitle}
            </p>
          </div>
        </div>
        {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
      </div>
    </div>
  );
}
