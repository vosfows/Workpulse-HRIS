import React from "react";

export type BadgeTone =
  | "slate"
  | "emerald"
  | "amber"
  | "rose"
  | "indigo"
  | "sky"
  | "violet";

const toneClasses: Record<BadgeTone, string> = {
  slate: "bg-slate-100 text-slate-700 ring-slate-200/80",
  emerald: "bg-emerald-50 text-emerald-700 ring-emerald-200/80",
  amber: "bg-amber-50 text-amber-800 ring-amber-200/90",
  rose: "bg-rose-50 text-rose-700 ring-rose-200/80",
  indigo: "bg-indigo-50 text-indigo-700 ring-indigo-200/80",
  sky: "bg-sky-50 text-sky-700 ring-sky-200/80",
  violet: "bg-violet-50 text-violet-700 ring-violet-200/80",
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
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap ${toneClasses[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
