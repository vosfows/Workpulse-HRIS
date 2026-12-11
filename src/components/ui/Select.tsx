"use client";

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { findNextEnabledIndex, type SelectOption } from "@/lib/select-utils";

export type { SelectOption };

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  size?: "sm" | "md";
  className?: string;
  ariaLabel?: string;
}

export function Select({
  value,
  onChange,
  options,
  placeholder = "Select an option...",
  disabled = false,
  size = "md",
  className = "",
  ariaLabel,
}: SelectProps) {
  const listboxId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUpward: boolean;
  } | null>(null);

  const selectedOption = options.find((o) => o.value === value) ?? null;
  const optionsRef = useRef(options);
  const valueRef = useRef(value);
  optionsRef.current = options;
  valueRef.current = value;

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const updatePosition = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUpward = spaceBelow < 240 && rect.top > 240;
      const menuWidth = Math.min(Math.max(rect.width, 160), Math.max(160, window.innerWidth - 16));
      const maxLeft = Math.max(8, window.innerWidth - menuWidth - 8);
      const clampedLeft = Math.max(8, Math.min(rect.left, maxLeft));
      setCoords({
        top: openUpward ? rect.top - 6 : rect.bottom + 6,
        left: clampedLeft,
        width: menuWidth,
        openUpward,
      });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const opts = optionsRef.current;
    const selectedIdx = opts.findIndex((o) => o.value === valueRef.current && !o.disabled);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : findNextEnabledIndex(opts, -1, 1));

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc, true);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc, true);
    };
  }, [open]);

  function selectAt(idx: number) {
    const opt = options[idx];
    if (!opt || opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (disabled) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        setActiveIndex((prev) => findNextEnabledIndex(options, prev, 1));
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        setActiveIndex((prev) => findNextEnabledIndex(options, prev, -1));
      }
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else if (activeIndex >= 0) {
        selectAt(activeIndex);
      }
    } else if (e.key === "Tab" && open) {
      setOpen(false);
    }
  }

  const sizeClass =
    size === "sm"
      ? "h-9 px-3 text-xs rounded-xl"
      : "h-10 px-3.5 text-sm rounded-xl";

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => !disabled && setOpen((o) => !o)}
        onKeyDown={handleKeyDown}
        className={`inline-flex items-center justify-between gap-2.5 border bg-white text-left transition-all shadow-2xs focus:outline-none ${sizeClass} ${
          open
            ? "border-[var(--brand-color)] ring-2 ring-[var(--brand-color)]/15"
            : "border-slate-200 hover:border-slate-300"
        } ${
          disabled
            ? "cursor-not-allowed bg-slate-50 text-slate-400"
            : "cursor-pointer text-slate-800"
        } ${className}`}
      >
        <span
          className={`truncate ${
            selectedOption ? "text-slate-900 font-medium" : "text-slate-400"
          }`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 ${
            open ? "rotate-180 text-[var(--brand-color)]" : ""
          }`}
        />
      </button>

      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              transform: coords.openUpward ? "translateY(-100%)" : undefined,
            }}
            className="z-[80]"
          >
            <div
              id={listboxId}
              role="listbox"
              className="max-h-64 overflow-y-auto rounded-2xl border border-indigo-100/90 bg-white/98 p-1.5 shadow-[0_16px_38px_-12px_rgba(15,23,42,0.18)] ring-1 ring-slate-950/5 backdrop-blur-md animate-popover"
            >
              {options.length === 0 ? (
                <div className="px-3 py-2 text-xs text-slate-400">No options</div>
              ) : (
                options.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      onMouseEnter={() => !opt.disabled && setActiveIndex(idx)}
                      onClick={() => selectAt(idx)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition ${
                        opt.disabled
                          ? "cursor-not-allowed text-slate-300"
                          : isSelected
                            ? "bg-indigo-50/80 text-indigo-950 font-semibold cursor-pointer"
                            : isActive
                              ? "bg-slate-100 text-slate-900 cursor-pointer"
                              : "text-slate-700 hover:bg-slate-50 cursor-pointer"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs sm:text-sm leading-tight">
                          {opt.label}
                        </p>
                        {opt.description && (
                          <p className="mt-0.5 truncate text-[11px] font-normal text-slate-400">
                            {opt.description}
                          </p>
                        )}
                      </div>
                      {isSelected && (
                        <Check
                          className="h-4 w-4 shrink-0"
                          style={{ color: "var(--brand-color)" }}
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
