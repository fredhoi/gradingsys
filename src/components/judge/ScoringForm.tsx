"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Lock,
  CheckCircle2,
  Minus,
  Plus,
  Send,
  AlertCircle,
} from "lucide-react";
import {
  calculateJudgeWeightedScore,
  type CriterionConfig,
  type CriterionScoreInput,
} from "@/lib/scoringEngine";
import type {
  CompetitionGroupRow,
  GroupCriterionRow,
  ParticipantRow,
} from "@/types/database";
import {
  fetchLatestGroupStatus,
  submitAndLockScore,
  type LockedSubmissionView,
} from "./judgeClient";
import {
  ConfirmSubmitModal,
  type ConfirmCriterionLine,
} from "./ConfirmSubmitModal";

interface ScoringFormProps {
  group: CompetitionGroupRow;
  criteria: GroupCriterionRow[];
  participant: ParticipantRow;
  judgeCode: string;
  webhookUrl?: string;
  lockedSubmission: LockedSubmissionView | null;
  hasNextPending: boolean;
  darkMode?: boolean;
  onBack: () => void;
  onLocked: (submission: LockedSubmissionView) => void;
  onNextPending: () => void;
}

const DEFAULT_SCORE = 80;

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SCORE;
  return Math.min(100, Math.max(1, Math.round(value * 100) / 100));
}

export function ScoringForm({
  group,
  criteria,
  participant,
  judgeCode,
  webhookUrl,
  lockedSubmission,
  hasNextPending,
  darkMode = false,
  onBack,
  onLocked,
  onNextPending,
}: ScoringFormProps) {
  const isGroupSettled = group.status !== "active";
  const isReadOnly = Boolean(lockedSubmission) || isGroupSettled;

  // Store raw string values per criterionId so users can clear/type freely
  const [rawInputs, setRawInputs] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    if (lockedSubmission) {
      for (const item of lockedSubmission.items) {
        initial[item.criterionId] = String(item.score);
      }
    } else {
      for (const c of criteria) {
        initial[c.id] = String(DEFAULT_SCORE);
      }
    }
    return initial;
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [preSubmitError, setPreSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Parse & validate scores
  const parsedState = useMemo(() => {
    const numericScores: Record<string, number> = {};
    const fieldErrors: Record<string, string> = {};
    let allValid = true;

    for (const c of criteria) {
      const lockedItem = lockedSubmission?.items.find(
        (item) => item.criterionId === c.id
      );
      if (lockedItem) {
        numericScores[c.id] = lockedItem.score;
        continue;
      }

      const raw = (rawInputs[c.id] ?? "").trim();
      if (!raw) {
        fieldErrors[c.id] = "請輸入分數";
        allValid = false;
        continue;
      }
      const num = Number(raw);
      if (!Number.isFinite(num) || num < 1 || num > 100) {
        fieldErrors[c.id] = "分數須介於 1 至 100 之間";
        allValid = false;
        continue;
      }
      numericScores[c.id] = Math.round(num * 100) / 100;
    }

    return { numericScores, fieldErrors, allValid };
  }, [criteria, rawInputs, lockedSubmission]);

  // Real-time weighted calculation via shared scoringEngine
  const engineResult = useMemo(() => {
    if (lockedSubmission) {
      return {
        weightedTotal: lockedSubmission.weightedTotal,
        scoresWithWeights: lockedSubmission.items.map((i) => ({
          name: i.name,
          score: i.score,
          weight: i.weight,
        })),
      };
    }

    if (!parsedState.allValid || criteria.length === 0) {
      return null;
    }

    try {
      const engineCriteria: CriterionConfig[] = criteria.map((c) => ({
        name: c.name,
        weight: Number(c.weight),
      }));
      const engineScores: CriterionScoreInput[] = criteria.map((c) => ({
        name: c.name,
        score: parsedState.numericScores[c.id],
      }));
      return calculateJudgeWeightedScore(engineCriteria, engineScores);
    } catch {
      return null;
    }
  }, [criteria, lockedSubmission, parsedState]);

  const handleScoreChange = (criterionId: string, nextValue: string) => {
    if (isReadOnly) return;
    setRawInputs((prev) => ({ ...prev, [criterionId]: nextValue }));
  };

  const handleStep = (criterionId: string, delta: number) => {
    if (isReadOnly) return;
    const current = Number(rawInputs[criterionId]);
    const base = Number.isFinite(current) ? current : DEFAULT_SCORE;
    const next = clampScore(base + delta);
    setRawInputs((prev) => ({ ...prev, [criterionId]: String(next) }));
  };

  const handleOpenConfirm = async () => {
    if (isReadOnly || !parsedState.allValid || !engineResult || checkingStatus) {
      return;
    }
    setSubmitError(null);
    setPreSubmitError(null);
    setCheckingStatus(true);
    try {
      const latestStatus = await fetchLatestGroupStatus(group.id);
      if (latestStatus === "draft") {
        setPreSubmitError("目前組別已暫停開放評分（準備中），暫時無法送出成績");
        return;
      }
      if (latestStatus !== null && latestStatus !== "active") {
        setPreSubmitError("此組別目前非開放評分狀態，暫時無法送出成績。");
        return;
      }
      setModalOpen(true);
    } catch (err) {
      setPreSubmitError(
        err instanceof Error ? err.message : "無法確認組別狀態，請稍後再試。"
      );
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleConfirmSubmit = async () => {
    if (isReadOnly || !parsedState.allValid) return;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const locked = await submitAndLockScore({
        group,
        criteria,
        participant,
        judgeCode,
        scoresByCriterionId: parsedState.numericScores,
        webhookUrl,
      });
      setModalOpen(false);
      onLocked(locked);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "提交失敗，請稍後再試。"
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const modalLines: ConfirmCriterionLine[] = criteria.map((c) => ({
    name: c.name,
    weight: Number(c.weight),
    score: parsedState.numericScores[c.id] ?? 0,
  }));

  return (
    <div
      className={`min-h-screen flex flex-col pb-36 transition-colors ${
        darkMode
          ? "judge-dark bg-[#121212] text-white"
          : "bg-[#FFFFFF] text-[#111827]"
      }`}
    >
      {/* =====================================================================
          高辨識度懸浮固定防呆橫幅（規範第四條：sticky top-0 z-50，特大粗體字）
         ===================================================================== */}
      <header className="sticky top-0 z-50 bg-[#121212] text-white border-b-4 border-[#FFB300] shadow-lg">
        <div className="max-w-3xl mx-auto px-4 py-3 sm:py-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#242424] hover:bg-[#333333] text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>返回參賽名單</span>
            </button>

            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-md bg-[#242424] text-xs font-semibold text-zinc-200">
                評審：{judgeCode}
              </span>
              {lockedSubmission ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-xs font-bold text-emerald-300">
                  <Lock className="w-3.5 h-3.5" />
                  已評分 (Locked)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FFB300]/20 border border-[#FFB300]/50 text-xs font-bold text-[#FFD54F]">
                  評分中
                </span>
              )}
            </div>
          </div>

          <div
            data-testid="anti-error-banner-target"
            className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight leading-snug text-[#FFD54F] break-words"
          >
            {group.group_name} － {participant.participant_code} －{" "}
            {participant.name_or_class}（{participant.performance_item}）
          </div>
        </div>
      </header>

      {/* Main Scoring Content */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-5 space-y-4">
        {lockedSubmission && (
          <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-300 p-4 sm:p-5 shadow-xs">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-emerald-100 text-emerald-700 shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-emerald-900">
                  已完成評分並鎖定（Locked）
                </h2>
                <p className="text-xs sm:text-sm text-emerald-800 mt-1">
                  送出時間：
                  {new Date(lockedSubmission.lockedAt).toLocaleString("zh-TW")}
                  {lockedSubmission.sheetsSynced === true &&
                    " · 已即時同步至 Google Sheets"}
                  {lockedSubmission.sheetsSynced === false &&
                    " · Google Sheets 同步未完成（資料庫已鎖定保存）"}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {hasNextPending && (
                    <button
                      type="button"
                      onClick={onNextPending}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold shadow-xs cursor-pointer"
                    >
                      <span>評分下一位待評參賽者</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onBack}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-300 text-sm font-bold cursor-pointer"
                  >
                    <span>返回名單</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {!lockedSubmission && isGroupSettled && (
          <div className="rounded-2xl bg-slate-100 border border-slate-300 p-4 flex items-center gap-3 text-slate-700">
            <Lock className="w-5 h-5 shrink-0 text-slate-500" />
            <span className="text-sm font-semibold">
              {group.status === "draft"
                ? "此組別目前處於『準備中』狀態，尚未開放評分，請等候管理員通知。"
                : "此組別已結算鎖定，僅供檢視，無法新增評分。"}
            </span>
          </div>
        )}

        {preSubmitError && (
          <div
            role="alert"
            className="rounded-2xl bg-rose-50 border-2 border-rose-300 p-4 flex items-start justify-between gap-3 text-rose-900 shadow-xs"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-bold">{preSubmitError}</div>
                <p className="text-xs text-rose-700 mt-1">
                  管理員已暫停此組別評分或狀態已變更，請返回組別畫面等候開放通知。
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onBack}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shrink-0 cursor-pointer"
            >
              返回等待畫面
            </button>
          </div>
        )}

        {/* Unified Criteria Cards */}
        <section className="space-y-3.5" aria-label="評分項目">
          {criteria.map((criterion, index) => {
            const rawVal = rawInputs[criterion.id] ?? "";
            const numVal = parsedState.numericScores[criterion.id];
            const errorMsg = parsedState.fieldErrors[criterion.id];
            const sliderVal =
              typeof numVal === "number" ? Math.round(numVal) : DEFAULT_SCORE;
            const contribution =
              typeof numVal === "number"
                ? (numVal * Number(criterion.weight)) / 100
                : null;

            return (
              <div
                key={criterion.id}
                className={`rounded-xl border p-4 sm:p-5 transition-colors ${
                  darkMode
                    ? isReadOnly
                      ? "bg-[#1A1A1A] border-[#2E2E2E]"
                      : errorMsg
                        ? "bg-[#1E1E1E] border-rose-500/60"
                        : "bg-[#1E1E1E] border-[#333333]"
                    : isReadOnly
                      ? "bg-[#F9FAFB] border-[#E5E7EB]"
                      : errorMsg
                        ? "bg-white border-rose-400"
                        : "bg-white border-[#E5E7EB]"
                }`}
              >
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#FFB300] text-[#111827] text-xs font-extrabold">
                        {index + 1}
                      </span>
                      <h3
                        className={`text-lg font-bold ${
                          darkMode ? "text-white" : "text-[#111827]"
                        }`}
                      >
                        {criterion.name}
                      </h3>
                    </div>
                    <p
                      className={`text-xs sm:text-sm font-medium mt-1 ${
                        darkMode ? "text-[#9CA3AF]" : "text-[#6B7280]"
                      }`}
                    >
                      統一權重：
                      <span
                        className={`font-bold ${
                          darkMode ? "text-[#FFD54F]" : "text-[#B45309]"
                        }`}
                      >
                        {Number(criterion.weight)}%
                      </span>
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <div
                      className={`text-xs font-medium ${
                        darkMode ? "text-[#9CA3AF]" : "text-[#6B7280]"
                      }`}
                    >
                      加權貢獻
                    </div>
                    <div
                      className={`text-base sm:text-lg font-bold tabular-nums ${
                        darkMode ? "text-[#FFD54F]" : "text-[#B45309]"
                      }`}
                    >
                      {contribution !== null ? `${contribution.toFixed(2)} 分` : "--"}
                    </div>
                  </div>
                </div>

                {criterion.description?.trim() && (
                  <div
                    data-testid={`criterion-description-${criterion.id}`}
                    className={`mb-3.5 rounded-lg border px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-line break-words ${
                      darkMode
                        ? "bg-[#2C2208]/60 border-[#FFB300]/30 text-amber-100"
                        : "bg-[#FFFBEB] border-[#FDE68A] text-[#78350F]"
                    }`}
                  >
                    <span className="font-bold mr-1">評分細則：</span>
                    {criterion.description.trim()}
                  </div>
                )}

                {/* Numeric Input + Stepper */}
                <div className="flex items-center gap-2.5 mb-3">
                  <button
                    type="button"
                    onClick={() => handleStep(criterion.id, -1)}
                    disabled={isReadOnly || sliderVal <= 1}
                    aria-label={`${criterion.name} 減 1 分`}
                    className={`w-12 h-12 rounded-lg border flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0 ${
                      darkMode
                        ? "border-[#333333] bg-[#242424] hover:bg-[#2E2E2E] text-white"
                        : "border-[#D1D5DB] bg-[#F9FAFB] hover:bg-[#F3F4F6] text-[#374151]"
                    }`}
                  >
                    <Minus className="w-5 h-5" />
                  </button>

                  <div className="relative flex-1">
                    <input
                      type="number"
                      inputMode="decimal"
                      min={1}
                      max={100}
                      step="any"
                      disabled={isReadOnly}
                      value={rawVal}
                      onChange={(e) =>
                        handleScoreChange(criterion.id, e.target.value)
                      }
                      aria-label={`${criterion.name} 分數（1 到 100）`}
                      className={`w-full h-12 rounded-lg border text-center text-2xl font-extrabold tabular-nums focus:outline-none focus:ring-2 ${
                        isReadOnly
                          ? darkMode
                            ? "bg-[#242424] border-[#333333] text-[#9CA3AF] cursor-not-allowed"
                            : "bg-[#F3F4F6] border-[#E5E7EB] text-[#6B7280] cursor-not-allowed"
                          : errorMsg
                            ? "bg-white border-rose-400 text-rose-700 focus:ring-rose-500"
                            : darkMode
                              ? "bg-[#141414] border-[#3A3A3A] text-white focus:ring-[#FFB300] focus:border-[#FFB300]"
                              : "bg-white border-[#D1D5DB] text-[#111827] focus:ring-[#FFB300] focus:border-[#FFB300]"
                      }`}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => handleStep(criterion.id, 1)}
                    disabled={isReadOnly || sliderVal >= 100}
                    aria-label={`${criterion.name} 加 1 分`}
                    className={`w-12 h-12 rounded-lg border flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0 ${
                      darkMode
                        ? "border-[#333333] bg-[#242424] hover:bg-[#2E2E2E] text-white"
                        : "border-[#D1D5DB] bg-[#F9FAFB] hover:bg-[#F3F4F6] text-[#374151]"
                    }`}
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>

                {/* Touch-friendly Slider */}
                <div className="space-y-1.5">
                  <input
                    type="range"
                    min={1}
                    max={100}
                    step={1}
                    disabled={isReadOnly}
                    value={sliderVal}
                    onChange={(e) =>
                      handleScoreChange(criterion.id, e.target.value)
                    }
                    aria-label={`${criterion.name} 滑桿`}
                    className="judge-slider w-full"
                  />
                  <div
                    className={`flex justify-between text-[11px] font-medium px-0.5 ${
                      darkMode ? "text-[#9CA3AF]" : "text-[#6B7280]"
                    }`}
                  >
                    <span>1 分</span>
                    <span>50 分</span>
                    <span>100 分</span>
                  </div>
                </div>

                {errorMsg && !isReadOnly && (
                  <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-rose-600">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      </main>

      {/* Fixed Bottom Total & Submit Bar */}
      <footer
        className={`fixed bottom-0 inset-x-0 z-40 backdrop-blur-md border-t shadow-[0_-4px_20px_rgba(15,23,42,0.08)] ${
          darkMode
            ? "bg-[#181818]/95 border-[#333333]"
            : "bg-white/95 border-[#E5E7EB]"
        }`}
      >
        <div className="max-w-3xl mx-auto px-4 pt-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] flex items-center justify-between gap-4">
          <div aria-live="polite">
            <div
              className={`text-xs font-semibold ${
                darkMode ? "text-[#9CA3AF]" : "text-[#6B7280]"
              }`}
            >
              即時加權總分
            </div>
            <div
              className={`text-2xl sm:text-3xl font-extrabold tabular-nums ${
                darkMode ? "text-[#FFD54F]" : "text-[#B45309]"
              }`}
            >
              {engineResult ? `${engineResult.weightedTotal.toFixed(2)} 分` : "--"}
            </div>
          </div>

          {lockedSubmission ? (
            <div className="inline-flex items-center gap-2 px-5 h-12 rounded-xl bg-emerald-100 text-emerald-800 font-bold text-sm sm:text-base border border-emerald-300">
              <Lock className="w-4 h-4" />
              <span>已評分鎖定</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                void handleOpenConfirm();
              }}
              disabled={
                isReadOnly ||
                !parsedState.allValid ||
                !engineResult ||
                checkingStatus
              }
              className="h-12 px-6 sm:px-8 rounded-xl bg-[#FFB300] hover:bg-[#FFA000] active:bg-[#F59E0B] text-[#111827] font-bold text-base flex items-center justify-center gap-2 shadow-sm disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{checkingStatus ? "檢查組別狀態..." : "確認送出"}</span>
            </button>
          )}
        </div>
      </footer>

      {/* Two-step Confirmation Modal */}
      <ConfirmSubmitModal
        open={modalOpen}
        isSubmitting={isSubmitting}
        submitError={submitError}
        group={group}
        participant={participant}
        judgeCode={judgeCode}
        scoreLines={modalLines}
        weightedTotal={engineResult?.weightedTotal ?? 0}
        onCancel={() => {
          if (!isSubmitting) setModalOpen(false);
        }}
        onConfirm={handleConfirmSubmit}
      />
    </div>
  );
}
