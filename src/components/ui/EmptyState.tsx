import React from "react";

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center animate-card-rise">
      {icon && (
        <div className="relative mb-4 flex h-16 w-16 items-center justify-center">
          <span className="absolute inset-0 rounded-3xl bg-gradient-to-tr from-indigo-100 via-violet-100/80 to-orange-100/80 opacity-85 blur-[1px]" />
          <span className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-white/95 text-indigo-500 shadow-xs ring-1 ring-indigo-100">
            {icon}
          </span>
        </div>
      )}
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      {description && (
        <p className="mt-1 max-w-sm text-xs text-slate-500 leading-relaxed">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
