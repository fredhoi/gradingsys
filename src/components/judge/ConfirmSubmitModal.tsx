"use client";

import React from "react";
import { AlertTriangle, Lock, X, Loader2, CheckCircle2 } from "lucide-react";
import type { CompetitionGroupRow, ParticipantRow } from "@/types/database";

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
  onCancel,
  onConfirm,
}: ConfirmSubmitModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-[#E5E7EB] overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header (Amber-Gold Brand Bar) */}
        <div className="flex items-center justify-between px-5 py-4 bg-[#FFB300] text-[#111827]">
          <div className="flex items-center gap-2.5">
            <Lock className="w-5 h-5 text-[#111827]" />
            <h2 id="confirm-modal-title" className="text-lg font-extrabold">
              確認送出並鎖定評分
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            aria-label="關閉確認視窗"
            className="p-1.5 rounded-lg text-[#111827]/75 hover:text-[#111827] hover:bg-black/10 disabled:opacity-50 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Group & Participant Summary */}
          <div className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-[#6B7280]">
              <span>比賽組別</span>
              <span>評審：{judgeCode}</span>
            </div>
            <div className="text-lg font-bold text-[#B45309]">
              {group.group_name}
            </div>
            <div className="pt-2 border-t border-[#E5E7EB]">
              <div className="text-xs font-semibold text-[#6B7280]">
                參賽者姓名 / 班級
              </div>
              <div className="text-base font-bold text-[#111827] mt-0.5">
                {participant.participant_code} － {participant.name_or_class}
              </div>
              <div className="text-sm text-[#4B5563] mt-0.5">
                表演項目：{participant.performance_item}
              </div>
            </div>
          </div>

          {/* Score Breakdown */}
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[#6B7280] mb-2">
              各單項分數明細
            </div>
            <div className="divide-y divide-[#F3F4F6] rounded-xl border border-[#E5E7EB] overflow-hidden">
              {scoreLines.map((line) => {
                const contribution = (line.score * line.weight) / 100;
                return (
                  <div
                    key={line.name}
                    className="flex items-center justify-between px-4 py-3 bg-white"
                  >
                    <div>
                      <div className="font-semibold text-[#111827] text-sm">
                        {line.name}
                      </div>
                      <div className="text-xs text-[#6B7280]">
                        權重 {line.weight}% · 加權貢獻 {contribution.toFixed(2)} 分
                      </div>
                    </div>
                    <div className="text-xl font-bold text-[#111827] tabular-nums">
                      {line.score}
                      <span className="text-xs font-normal text-[#6B7280] ml-1">
                        分
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Weighted Total */}
          <div className="flex items-center justify-between rounded-xl bg-[#FEF3C7] border border-[#FDE68A] px-4 py-3.5">
            <span className="text-sm font-bold text-[#92400E]">加權總分</span>
            <span className="text-2xl font-extrabold text-[#B45309] tabular-nums">
              {weightedTotal.toFixed(2)} 分
            </span>
          </div>

          {/* Irreversible Lock Warning */}
          <div className="flex items-start gap-2.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3.5 py-3 text-xs text-[#92400E]">
            <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
            <p className="leading-relaxed font-medium">
              請再次核對以上組別、參賽者與分數。點擊「確認鎖定送出」後，該筆評分將立即鎖定，
              <strong>無法修改或重新提交</strong>。
            </p>
          </div>

          {submitError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm font-medium text-rose-700">
              {submitError}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 bg-[#F9FAFB] border-t border-[#E5E7EB] flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="flex-1 h-12 rounded-xl border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6] text-[#374151] font-bold text-sm disabled:opacity-50 cursor-pointer"
          >
            返回修改
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="flex-[1.5] h-12 rounded-xl bg-[#FFB300] hover:bg-[#FFA000] active:bg-[#F59E0B] text-[#111827] font-bold text-sm flex items-center justify-center gap-2 shadow-sm disabled:opacity-60 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>送出鎖定中...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>確認鎖定送出</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
