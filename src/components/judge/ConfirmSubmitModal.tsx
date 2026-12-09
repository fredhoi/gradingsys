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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-slate-900 text-white">
          <div className="flex items-center gap-2.5">
            <Lock className="w-5 h-5 text-amber-400" />
            <h2 id="confirm-modal-title" className="text-lg font-bold">
              確認送出並鎖定評分
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            aria-label="關閉確認視窗"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Group & Participant Summary */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>比賽組別</span>
              <span>評審：{judgeCode}</span>
            </div>
            <div className="text-lg font-bold text-indigo-700">
              {group.group_name}
            </div>
            <div className="pt-2 border-t border-slate-200">
              <div className="text-xs font-semibold text-slate-500">
                參賽者姓名 / 班級
              </div>
              <div className="text-base font-bold text-slate-900 mt-0.5">
                {participant.participant_code} － {participant.name_or_class}
              </div>
              <div className="text-sm text-slate-600 mt-0.5">
                表演項目：{participant.performance_item}
              </div>
            </div>
          </div>

          {/* Score Breakdown */}
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              各單項分數明細
            </div>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
              {scoreLines.map((line) => {
                const contribution = (line.score * line.weight) / 100;
                return (
                  <div
                    key={line.name}
                    className="flex items-center justify-between px-4 py-3 bg-white"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 text-sm">
                        {line.name}
                      </div>
                      <div className="text-xs text-slate-500">
                        權重 {line.weight}% · 加權貢獻 {contribution.toFixed(2)} 分
                      </div>
                    </div>
                    <div className="text-xl font-bold text-slate-900 tabular-nums">
                      {line.score}
                      <span className="text-xs font-normal text-slate-500 ml-1">
                        分
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Weighted Total */}
          <div className="flex items-center justify-between rounded-xl bg-indigo-50 border border-indigo-200 px-4 py-3.5">
            <span className="text-sm font-bold text-indigo-900">加權總分</span>
            <span className="text-2xl font-extrabold text-indigo-700 tabular-nums">
              {weightedTotal.toFixed(2)} 分
            </span>
          </div>

          {/* Irreversible Lock Warning */}
          <div className="flex items-start gap-2.5 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-3 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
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
        <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="flex-1 h-12 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-sm disabled:opacity-50 cursor-pointer"
          >
            返回修改
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="flex-[1.5] h-12 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm disabled:opacity-60 cursor-pointer"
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
