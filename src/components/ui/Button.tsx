"use client";

import React from "react";

type Variant = "primary" | "secondary" | "danger" | "warning" | "ghost";
type Size = "sm" | "md" | "lg";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

const variantClasses: Record<Variant, string> = {
  primary:
    "bg-[var(--brand-color)] text-white hover:brightness-105 hover:-translate-y-[0.5px] shadow-[0_6px_16px_-6px_rgba(79,70,229,0.55)] hover:shadow-[0_10px_22px_-6px_rgba(79,70,229,0.65)] focus-visible:ring-[var(--brand-color)]",
  secondary:
    "bg-white/95 text-slate-700 border border-slate-200/90 hover:bg-indigo-50/40 hover:border-indigo-200/80 hover:text-slate-900 shadow-2xs focus-visible:ring-indigo-300",
  danger:
    "bg-rose-600 text-white hover:bg-rose-700 hover:-translate-y-[0.5px] shadow-[0_6px_16px_-6px_rgba(225,29,72,0.5)] focus-visible:ring-rose-500",
  warning:
    "bg-amber-600 text-white hover:bg-amber-700 hover:-translate-y-[0.5px] shadow-[0_6px_16px_-6px_rgba(217,119,6,0.45)] focus-visible:ring-amber-500",
  ghost:
    "bg-transparent text-slate-600 hover:bg-indigo-50/70 hover:text-slate-900 focus-visible:ring-indigo-300",
};

const sizeClasses: Record<Size, string> = {
  sm: "h-8 px-3 text-xs rounded-xl gap-1.5",
  md: "h-9.5 px-4 text-sm rounded-xl gap-2",
  lg: "h-12 px-6 text-base rounded-2xl gap-2.5",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  className = "",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-medium transition-all duration-150 active:scale-[0.985] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...props}
    >
      {loading && (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {children}
    </button>
  );
}
