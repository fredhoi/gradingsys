import React from "react";

export type BadgeVariant =
  | "neutral"
  | "draft"
  | "active"
  | "settled"
  | "danger"
  | "info"
  | "gold"
  | "accent";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  neutral:
    "bg-[var(--surface-subtle)] text-[var(--ink-secondary)] border-[var(--border-default)]",
  draft: "bg-amber-50 text-amber-800 border-amber-200",
  active: "bg-[var(--brand-accent-soft)] text-[var(--brand-accent-ink)] border-orange-200",
  settled: "bg-emerald-50 text-emerald-800 border-emerald-200",
  danger: "bg-rose-50 text-rose-800 border-rose-200",
  info: "bg-sky-50 text-sky-800 border-sky-200",
  gold: "bg-amber-100 text-amber-900 border-amber-300",
  accent: "bg-[var(--brand-accent)] text-[var(--brand-on-accent)] border-transparent",
};

export function Badge({
  variant = "neutral",
  className = "",
  children,
  ...rest
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold whitespace-nowrap leading-none ${BADGE_CLASSES[variant]} ${className}`}
      {...rest}
    >
      {children}
    </span>
  );
}
