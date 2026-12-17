"use client";

import React from "react";
import { AlertTriangle, Lock, X, CheckCircle2 } from "lucide-react";
import type { CompetitionGroupRow, ParticipantRow } from "@/types/database";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";

export interface ConfirmCriterionLine {
  name: string;
  weight: number;
  score: number;
}

interface ConfirmSubmitModalProps {
  open: boolean;
  isSubmitting: boolean;
  submitError: string | null;
  group: CompetitionGroupRow;
  participant: ParticipantRow;
  judgeCode: string;
  scoreLines: ConfirmCriterionLine[];
  weightedTotal: number;
  darkMode?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmSubmitModal({
  open,
  isSubmitting,
  submitError,
  group,
  participant,
  judgeCode,
  scoreLines,
  weightedTotal,
  darkMode = false,
  onCancel,
  onConfirm,
}: ConfirmSubmitModalProps) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      closeDisabled={isSubmitting}
      titleId="confirm-modal-title"
      maxWidthClass="sm:max-w-xl"
      mobileBottomSheet
      darkMode={darkMode}
    >
      {/* Mobile Bottom-Sheet Visual Drag Handle */}
      <div className="sm:hidden flex justify-center pt-2.5 pb-1 bg-[var(--judge-accent)]">
        <span className="w-10 h-1 rounded-full bg-black/25" aria-hidden="true" />
      </div>

      {/* Header (Stage Amber-Gold Bar) */}
      <div className="flex items-center justify-between px-5 pt-2.5 pb-4 sm:py-4 bg-[var(--judge-accent)] text-[var(--judge-on-accent)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <Lock className="w-5 h-5 shrink-0" aria-hidden="true" />
          <h2 id="confirm-modal-title" className="text-lg font-extrabold truncate">
            確認送出並鎖定評分
          </h2>
        </div>
        <button
          type="button"
          onClick={onCancel}
          disabled={isSubmitting}
          aria-label="關閉確認視窗"
          className="w-10 h-10 rounded-xl flex items-center justify-center text-[var(--judge-on-accent)]/80 hover:text-[var(--judge-on-accent)] hover:bg-black/10 disabled:opacity-50 transition-colors"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {/* Body */}
      <div className="p-5 overflow-y-auto overscroll-contain space-y-4">
        {/* Group & Participant Summary */}
        <div className="rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-default)] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--ink-muted)]">
            <span>比賽組別</span>
            <span className="font-mono">評審：{judgeCode}</span>
          </div>
          <div className="text-lg font-extrabold text-[var(--brand-accent-ink)]">
            {group.group_name}
          </div>
          <div className="pt-2.5 border-t border-[var(--border-default)]">
            <div className="text-xs font-semibold text-[var(--ink-muted)]">
              參賽者姓名 / 班級
            </div>
            <div className="text-base font-bold text-[var(--ink-primary)] mt-0.5">
              {participant.participant_code} － {participant.name_or_class}
            </div>
            <div className="text-sm text-[var(--ink-secondary)] mt-0.5">
              表演項目：{participant.performance_item}
            </div>
          </div>
        </div>

        {/* Score Breakdown */}
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)] mb-2">
            各單項分數明細
          </div>
          <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-default)] overflow-hidden">
            {scoreLines.map((line) => {
              const contribution = (line.score * line.weight) / 100;
              return (
                <div
                  key={line.name}
                  className="flex items-center justify-between px-4 py-3 bg-[var(--surface-elevated)]"
                >
                  <div>
                    <div className="font-semibold text-[var(--ink-primary)] text-sm">
                      {line.name}
                    </div>
                    <div className="text-xs text-[var(--ink-muted)]">
                      權重 {line.weight}% · 加權貢獻 {contribution.toFixed(2)} 分
                    </div>
                  </div>
                  <div className="text-xl font-extrabold text-[var(--ink-primary)] tabular-nums">
                    {line.score}
                    <span className="text-xs font-medium text-[var(--ink-muted)] ml-1">
                      分
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Weighted Total */}
        <div
          className={`flex items-center justify-between rounded-2xl border px-4 py-3.5 ${
            darkMode
              ? "bg-amber-500/15 border-amber-400/35"
              : "bg-amber-50 border-amber-200"
          }`}
        >
          <span
            className={`text-sm font-bold ${
              darkMode ? "text-amber-200" : "text-amber-900"
            }`}
          >
            加權總分
          </span>
          <span
            className={`text-2xl font-extrabold tabular-nums ${
              darkMode ? "text-amber-300" : "text-amber-800"
            }`}
          >
            {weightedTotal.toFixed(2)} 分
          </span>
        </div>

        {/* Irreversible Lock Warning */}
        <div
          className={`flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-xs leading-relaxed ${
            darkMode
              ? "bg-amber-500/10 border-amber-400/30 text-amber-100"
              : "bg-amber-50/80 border-amber-200 text-amber-900"
          }`}
        >
          <AlertTriangle
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              darkMode ? "text-amber-300" : "text-amber-600"
            }`}
            aria-hidden="true"
          />
          <p className="font-medium">
            請再次核對以上組別、參賽者與分數。點擊「確認鎖定送出」後，該筆評分將立即鎖定，
            <strong>無法修改或重新提交</strong>。
          </p>
        </div>

        {submitError && <Alert variant="danger">{submitError}</Alert>}
      </div>

      {/* Footer with Safe Area */}
      <div className="px-5 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] bg-[var(--surface-subtle)] border-t border-[var(--border-default)] flex gap-3">
        <Button
          type="button"
          variant="secondary"
          size="lg"
          onClick={onCancel}
          disabled={isSubmitting}
          className="flex-1 min-h-[48px] text-sm"
        >
          返回修改
        </Button>
        <Button
          type="button"
          variant="judge"
          size="lg"
          loading={isSubmitting}
          onClick={onConfirm}
          className="flex-[1.5] min-h-[48px] text-sm font-bold"
        >
          {!isSubmitting && (
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
          )}
          <span>{isSubmitting ? "送出鎖定中..." : "確認鎖定送出"}</span>
        </Button>
      </div>
    </Modal>
  );
}
