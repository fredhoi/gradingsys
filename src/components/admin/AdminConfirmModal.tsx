"use client";

import React from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";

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

const BUTTON_STYLES: Record<AdminConfirmVariant, string> = {
  danger: "bg-rose-600 hover:bg-rose-500 text-white",
  warning: "bg-amber-600 hover:bg-amber-500 text-white",
  primary: "bg-[#E85D2A] hover:bg-[#D14D1D] text-white",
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
  if (!open) return null;

  const isInputEmpty =
    Boolean(onInputChange) && !(inputValue ?? "").trim();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#FAF7F5]/75 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-confirm-title"
    >
      <div className="w-full max-w-md bg-white border border-[#DDD3CA] rounded-2xl shadow-2xl overflow-hidden text-[#1A1A1A]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E7DFD8] bg-[#FAF7F5]">
          <div className="flex items-center gap-2.5">
            <AlertTriangle
              className={`w-5 h-5 ${
                variant === "danger"
                  ? "text-rose-400"
                  : variant === "warning"
                    ? "text-amber-400"
                    : "text-[#E85D2A]"
              }`}
            />
            <h3 id="admin-confirm-title" className="text-base font-bold text-[#1A1A1A]">
              {title}
            </h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="關閉視窗"
            className="p-1.5 rounded-lg text-[#6B6560] hover:text-[#1A1A1A] hover:bg-[#EFEAE6] disabled:opacity-50 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && !isInputEmpty) {
              onConfirm();
            }
          }}
          className="p-5 space-y-4"
        >
          <div className="text-sm text-[#4A4540] leading-relaxed">
            {description}
          </div>

          {onInputChange && (
            <div className="space-y-1.5">
              {inputLabel && (
                <label className="block text-xs font-semibold text-[#4A4540]">
                  {inputLabel}
                </label>
              )}
              <input
                type="text"
                autoFocus
                disabled={busy}
                value={inputValue ?? ""}
                onChange={(e) => onInputChange(e.target.value)}
                placeholder={inputPlaceholder}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF7F5] border border-[#DDD3CA] text-sm text-[#1A1A1A] placeholder:text-[#8C847D] focus:outline-none focus:ring-2 focus:ring-[#E85D2A]"
              />
            </div>
          )}

          {warningText && (
            <div
              className={`p-3 rounded-xl border text-xs leading-relaxed ${
                variant === "danger"
                  ? "bg-rose-500/10 border-rose-500/30 text-rose-800"
                  : "bg-amber-500/10 border-amber-500/30 text-amber-800"
              }`}
            >
              {warningText}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-800">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="px-4 py-2 rounded-xl bg-[#EFEAE6] hover:bg-[#E7DFD8] disabled:opacity-50 text-xs font-semibold text-[#2D2926] transition"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={busy || isInputEmpty}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl disabled:opacity-50 text-xs font-bold transition shadow ${BUTTON_STYLES[variant]}`}
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {busy ? "處理中..." : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
