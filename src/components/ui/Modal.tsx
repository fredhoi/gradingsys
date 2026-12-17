"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  titleId: string;
  closeDisabled?: boolean;
  maxWidthClass?: string;
  mobileBottomSheet?: boolean;
  darkMode?: boolean;
  children: React.ReactNode;
}

export function Modal({
  open,
  onClose,
  titleId,
  closeDisabled = false,
  maxWidthClass = "sm:max-w-lg",
  mobileBottomSheet = false,
  darkMode = false,
  children,
}: ModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !closeDisabled) {
        event.preventDefault();
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    // Move initial focus into the dialog container if nothing inside is focused
    const timer = window.setTimeout(() => {
      if (
        containerRef.current &&
        !containerRef.current.contains(document.activeElement)
      ) {
        containerRef.current.focus();
      }
    }, 0);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = originalOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, [open, closeDisabled, onClose]);

  if (!open || !mounted) return null;

  const activeTheme =
    document.querySelector("[data-theme]")?.getAttribute("data-theme") ??
    undefined;

  return createPortal(
    <div
      data-theme={activeTheme}
      className={`fixed inset-0 z-50 flex justify-center backdrop-blur-xs ${
        mobileBottomSheet
          ? "items-end sm:items-center p-0 sm:p-4"
          : "items-center p-4"
      } ${darkMode ? "judge-dark" : ""}`}
      style={{ backgroundColor: "var(--modal-scrim)" }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !closeDisabled) {
          onClose();
        }
      }}
    >
      <div
        ref={containerRef}
        tabIndex={-1}
        className={`w-full ${maxWidthClass} bg-[var(--surface-elevated)] text-[var(--ink-primary)] border border-[var(--border-default)] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col focus:outline-none ${
          mobileBottomSheet ? "rounded-t-3xl sm:rounded-2xl" : "rounded-2xl"
        }`}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}
