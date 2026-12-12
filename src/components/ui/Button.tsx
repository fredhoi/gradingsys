"use client";

import React from "react";
import { Loader2 } from "lucide-react";

export type ButtonVariant =
  | "primary"
  | "judge"
  | "secondary"
  | "ghost"
  | "danger"
  | "warning"
  | "success"
  | "dark";

export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  pill?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-[var(--brand-on-accent)] border border-transparent shadow-xs",
  judge:
    "bg-[var(--judge-accent)] hover:bg-[var(--judge-accent-hover)] text-[var(--judge-on-accent)] border border-transparent shadow-xs",
  secondary:
    "bg-[var(--surface-elevated)] hover:bg-[var(--surface-subtle)] text-[var(--ink-primary)] border border-[var(--border-default)] shadow-2xs",
  ghost:
    "bg-transparent hover:bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] border border-transparent",
  danger:
    "bg-rose-600 hover:bg-rose-700 text-white border border-transparent shadow-xs",
  warning:
    "bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300",
  success:
    "bg-emerald-600 hover:bg-emerald-700 text-white border border-transparent shadow-xs",
  dark:
    "bg-[var(--surface-inverse)] hover:bg-[#222228] text-[var(--ink-inverse)] border border-transparent shadow-xs",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "min-h-[36px] px-3.5 py-1.5 text-xs gap-1.5",
  md: "min-h-[44px] px-4 py-2 text-sm gap-2",
  lg: "min-h-[48px] px-6 py-3 text-base gap-2",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = "primary",
      size = "md",
      loading = false,
      pill = false,
      disabled,
      className = "",
      type = "button",
      children,
      ...rest
    },
    ref
  ) {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        className={`inline-flex items-center justify-center font-semibold transition-colors duration-150 active:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer select-none ${
          pill ? "rounded-full" : "rounded-xl"
        } ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
        {...rest}
      >
        {loading && (
          <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
        )}
        {children}
      </button>
    );
  }
);
