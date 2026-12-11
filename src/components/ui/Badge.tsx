import React from "react";

export type BadgeTone =
  | "slate"
  | "emerald"
  | "amber"
  | "rose"
  | "indigo"
  | "sky"
  | "violet"
  | "peach"
  | "mint"
  | "lavender";

const toneClasses: Record<BadgeTone, string> = {
  slate: "bg-slate-100/90 text-slate-700 ring-slate-200/80",
  emerald: "bg-emerald-50/95 text-emerald-700 ring-emerald-200/80",
  amber: "bg-amber-50/95 text-amber-800 ring-amber-200/90",
  rose: "bg-rose-50/95 text-rose-700 ring-rose-200/80",
  indigo: "bg-indigo-50/95 text-indigo-700 ring-indigo-200/80",
  sky: "bg-sky-50/95 text-sky-700 ring-sky-200/80",
  violet: "bg-violet-50/95 text-violet-700 ring-violet-200/80",
  peach: "bg-orange-50/95 text-orange-800 ring-orange-200/80",
  mint: "bg-teal-50/95 text-teal-800 ring-teal-200/80",
  lavender: "bg-purple-50/95 text-purple-700 ring-purple-200/80",
};

export function Badge({
  tone = "slate",
  className = "",
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap transition-colors ${toneClasses[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
