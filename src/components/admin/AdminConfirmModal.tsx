"use client";

import React from "react";
import { AlertTriangle, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button, type ButtonVariant } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";

export type AdminConfirmVariant = "danger" | "warning" | "primary";

interface AdminConfirmModalProps {
  open: boolean;
  title: string;
  description: React.ReactNode;
  warningText?: string;
  confirmLabel: string;
  variant?: AdminConfirmVariant;
  busy?: boolean;
  error?: string | null;
  inputLabel?: string;
  inputValue?: string;
  inputPlaceholder?: string;
  onInputChange?: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

const VARIANT_TO_BUTTON: Record<AdminConfirmVariant, ButtonVariant> = {
  danger: "danger",
  warning: "warning",
  primary: "primary",
};

export function AdminConfirmModal({
  open,
  title,
  description,
  warningText,
  confirmLabel,
  variant = "danger",
  busy = false,
  error = null,
  inputLabel,
  inputValue,
  inputPlaceholder,
  onInputChange,
  onCancel,
  onConfirm,
}: AdminConfirmModalProps) {
  const isInputEmpty =
    Boolean(onInputChange) && !(inputValue ?? "").trim();

  return (
    <Modal
      open={open}
      onClose={onCancel}
      closeDisabled={busy}
      titleId="admin-confirm-title"
      maxWidthClass="sm:max-w-md"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-default)] bg-[var(--surface-subtle)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <AlertTriangle
            aria-hidden="true"
            className={`w-5 h-5 shrink-0 ${
              variant === "danger"
                ? "text-rose-600"
                : variant === "warning"
                  ? "text-amber-600"
                  : "text-[var(--brand-accent)]"
            }`}
          />
          <h3
            id="admin-confirm-title"
            className="text-base font-bold text-[var(--ink-primary)] truncate"
          >
            {title}
          </h3>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          aria-label="關閉視窗"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-muted)] disabled:opacity-50 transition-colors"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && !isInputEmpty) {
            onConfirm();
          }
        }}
        className="p-5 space-y-4 overflow-y-auto"
      >
        <div className="text-sm text-[var(--ink-secondary)] leading-relaxed">
          {description}
        </div>

        {onInputChange && (
          <div className="space-y-1.5">
            {inputLabel && (
              <label
                htmlFor="admin-confirm-input"
                className="block text-xs font-semibold text-[var(--ink-secondary)]"
              >
                {inputLabel}
              </label>
            )}
            <input
              id="admin-confirm-input"
              type="text"
              autoFocus
              disabled={busy}
              value={inputValue ?? ""}
              onChange={(e) => onInputChange(e.target.value)}
              placeholder={inputPlaceholder}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-strong)] text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
            />
          </div>
        )}

        {warningText && (
          <Alert variant={variant === "danger" ? "danger" : "warning"}>
            {warningText}
          </Alert>
        )}

        {error && <Alert variant="danger">{error}</Alert>}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={onCancel}
          >
            取消
          </Button>
          <Button
            type="submit"
            variant={VARIANT_TO_BUTTON[variant]}
            size="sm"
            loading={busy}
            disabled={isInputEmpty}
          >
            {busy ? "處理中..." : confirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
