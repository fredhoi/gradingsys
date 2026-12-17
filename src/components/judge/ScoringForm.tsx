"use client";

import React, { useMemo, useRef, useState } from "react";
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
  embedded?: boolean;
  onBack: () => void;
  onLocked: (submission: LockedSubmissionView) => void;
  onNextPending: () => void;
}

const DEFAULT_SCORE = 80;

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SCORE;
  return Math.min(100, Math.max(1, Math.round(value * 100) / 100));
}

function getDraftStorageKey(
  groupId: string,
  participantId: string,
  judgeCode: string
): string {
  return `gradingsys_draft_v1:${groupId}:${participantId}:${judgeCode}`;
}

function saveDraftInputs(key: string, inputs: Record<string, string>) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(inputs));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function clearDraftInputs(key: string) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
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
  embedded = false,
  onBack,
  onLocked,
  onNextPending,
}: ScoringFormProps) {
  const isGroupSettled = group.status !== "active";
  const isReadOnly = Boolean(lockedSubmission) || isGroupSettled;
  const draftKey = getDraftStorageKey(group.id, participant.id, judgeCode);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Store raw string values per criterionId; restore unsent draft from sessionStorage if available
  const [rawInputs, setRawInputs] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    if (lockedSubmission) {
      for (const item of lockedSubmission.items) {
        initial[item.criterionId] = String(item.score);
      }
      return initial;
    }

    let restored: Record<string, unknown> | null = null;
    if (typeof window !== "undefined") {
      try {
        const raw = window.sessionStorage.getItem(draftKey);
        if (raw) {
          const parsed = JSON.parse(raw) as unknown;
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            restored = parsed as Record<string, unknown>;
          }
        }
      } catch {
        restored = null;
      }
    }

    for (const c of criteria) {
      const savedVal = restored?.[c.id];
      initial[c.id] =
        typeof savedVal === "string" ? savedVal : String(DEFAULT_SCORE);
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
    setRawInputs((prev) => {
      const updated = { ...prev, [criterionId]: nextValue };
      saveDraftInputs(draftKey, updated);
      return updated;
    });
  };

  const handleStep = (criterionId: string, delta: number) => {
    if (isReadOnly) return;
    setRawInputs((prev) => {
      const current = Number(prev[criterionId]);
      const base = Number.isFinite(current) ? current : DEFAULT_SCORE;
      const next = clampScore(base + delta);
      const updated = { ...prev, [criterionId]: String(next) };
      saveDraftInputs(draftKey, updated);
      return updated;
    });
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
      clearDraftInputs(draftKey);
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
      style={{ ["--sticky-header-offset" as string]: "8.5rem" }}
      className={
        embedded
          ? `h-full flex flex-col overflow-hidden transition-colors bg-[var(--surface-canvas)] text-[var(--ink-primary)] ${
              darkMode ? "judge-dark" : ""
            }`
          : `min-h-dvh flex flex-col pb-36 transition-colors bg-[var(--surface-canvas)] text-[var(--ink-primary)] ${
              darkMode ? "judge-dark" : ""
            }`
      }
    >
      {/* =====================================================================
          高辨識度懸浮固定防呆橫幅（規範第四條：sticky top-0 z-50，特大粗體字）
         ===================================================================== */}
      <header className="sticky top-0 z-50 bg-[#101013] text-white border-b-4 border-[var(--judge-accent)] shadow-lg shrink-0">
        <div
          className={`max-w-3xl mx-auto pb-3 sm:py-4 ${
            embedded
              ? "px-5 pt-3.5"
              : "pt-[calc(0.75rem+env(safe-area-inset-top))] pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))] sm:px-6"
          }`}
        >
          <div className="flex flex-nowrap items-center justify-between gap-2 mb-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 active:bg-white/20 text-xs sm:text-sm font-semibold text-white transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              {embedded ? (
                <span>組別標準</span>
              ) : (
                <>
                  <span className="sm:hidden">返回</span>
                  <span className="hidden sm:inline">返回參賽名單</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-2 shrink-0">
              <span className="px-2.5 py-1 rounded-lg bg-white/10 font-mono text-xs font-semibold text-zinc-200">
                {judgeCode}
              </span>
              {lockedSubmission ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-xs font-bold text-emerald-300">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>已鎖定</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400/20 border border-amber-400/50 text-xs font-bold text-amber-300">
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
      <main
        className={
          embedded
            ? "flex-1 overflow-y-auto overscroll-contain w-full max-w-3xl mx-auto px-5 py-5 space-y-4"
            : "flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-5 space-y-4"
        }
      >
        {lockedSubmission && (
          <div
            className={`rounded-2xl border-2 p-4 sm:p-5 shadow-xs ${
              darkMode
                ? "bg-emerald-950/45 border-emerald-500/45 text-emerald-100"
                : "bg-emerald-50 border-emerald-300 text-emerald-950"
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`p-2 rounded-xl shrink-0 ${
                  darkMode
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-emerald-100 text-emerald-700"
                }`}
              >
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="flex-1 min-w-0">
                <h2
                  className={`text-base sm:text-lg font-bold ${
                    darkMode ? "text-emerald-200" : "text-emerald-900"
                  }`}
                >
                  已完成評分並鎖定（Locked）
                </h2>
                <p
                  className={`text-xs sm:text-sm mt-1 ${
                    darkMode ? "text-emerald-200/85" : "text-emerald-800"
                  }`}
                >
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
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-sm font-bold shadow-xs transition-colors"
                    >
                      <span>評分下一位待評參賽者</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                  {!embedded && (
                    <button
                      type="button"
                      onClick={onBack}
                      className={`inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-xl border text-sm font-bold transition-colors ${
                        darkMode
                          ? "bg-emerald-900/50 hover:bg-emerald-900 border-emerald-500/40 text-emerald-100"
                          : "bg-white hover:bg-emerald-100 border-emerald-300 text-emerald-900"
                      }`}
                    >
                      <span>返回名單</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {!lockedSubmission && isGroupSettled && (
          <div className="rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-default)] p-4 flex items-center gap-3 text-[var(--ink-secondary)]">
            <Lock
              className="w-5 h-5 shrink-0 text-[var(--ink-muted)]"
              aria-hidden="true"
            />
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
            className={`rounded-2xl border-2 p-4 flex items-start justify-between gap-3 shadow-xs ${
              darkMode
                ? "bg-rose-950/50 border-rose-500/50 text-rose-100"
                : "bg-rose-50 border-rose-300 text-rose-900"
            }`}
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  darkMode ? "text-rose-400" : "text-rose-600"
                }`}
                aria-hidden="true"
              />
              <div>
                <div className="text-sm font-bold">{preSubmitError}</div>
                <p
                  className={`text-xs mt-1 ${
                    darkMode ? "text-rose-200/85" : "text-rose-700"
                  }`}
                >
                  管理員已暫停此組別評分或狀態已變更，請返回組別畫面等候開放通知。
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onBack}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shrink-0"
            >
              返回等待畫面
            </button>
          </div>
        )}

        {/* Unified Criteria Cards */}
        <section className="space-y-4" aria-label="評分項目">
          {criteria.map((criterion, index) => {
            const rawVal = rawInputs[criterion.id] ?? "";
            const numVal = parsedState.numericScores[criterion.id];
            const errorMsg = parsedState.fieldErrors[criterion.id];
            const sliderVal =
              typeof numVal === "number" ? Math.round(numVal) : DEFAULT_SCORE;
            const sliderPct = Math.max(
              0,
              Math.min(100, ((sliderVal - 1) / 99) * 100)
            );
            const contribution =
              typeof numVal === "number"
                ? (numVal * Number(criterion.weight)) / 100
                : null;

            return (
              <div
                key={criterion.id}
                className={`rounded-2xl border p-4 sm:p-5 transition-colors shadow-2xs ${
                  isReadOnly
                    ? "bg-[var(--surface-subtle)] border-[var(--border-default)]"
                    : errorMsg
                      ? "bg-[var(--surface-elevated)] border-rose-500"
                      : "bg-[var(--surface-elevated)] border-[var(--border-default)]"
                }`}
              >
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-[var(--judge-accent)] text-[var(--judge-on-accent)] text-xs font-extrabold shrink-0">
                        {index + 1}
                      </span>
                      <h3 className="text-lg font-bold text-[var(--ink-primary)]">
                        {criterion.name}
                      </h3>
                    </div>
                    <p className="text-xs sm:text-sm font-medium mt-1 text-[var(--ink-muted)]">
                      統一權重：
                      <span className="font-bold text-[var(--brand-accent-ink)]">
                        {Number(criterion.weight)}%
                      </span>
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-xs font-medium text-[var(--ink-muted)]">
                      加權貢獻
                    </div>
                    <div className="text-base sm:text-lg font-extrabold tabular-nums text-[var(--brand-accent-ink)]">
                      {contribution !== null ? `${contribution.toFixed(2)} 分` : "--"}
                    </div>
                  </div>
                </div>

                {criterion.description?.trim() && (
                  <div
                    data-testid={`criterion-description-${criterion.id}`}
                    className={`mb-4 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-line break-words ${
                      darkMode
                        ? "bg-amber-500/12 border-amber-400/30 text-amber-100"
                        : "bg-amber-50 border-amber-200 text-amber-950"
                    }`}
                  >
                    <span className="font-bold mr-1">評分細則：</span>
                    {criterion.description.trim()}
                  </div>
                )}

                {/* Pure Numeric Input + -1 / +1 Stepper (>= 48x48px touch targets) */}
                <div className="flex items-center gap-3 mb-2">
                  <button
                    type="button"
                    onClick={() => handleStep(criterion.id, -1)}
                    disabled={isReadOnly || sliderVal <= 1}
                    aria-label={`${criterion.name} 減 1 分`}
                    className="w-12 h-12 md:w-14 md:h-14 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-muted)] active:scale-95 text-[var(--ink-primary)] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed shrink-0 transition-[background-color,transform]"
                  >
                    <Minus className="w-5 h-5" aria-hidden="true" />
                  </button>

                  <div className="relative flex-1">
                    <input
                      ref={(el) => {
                        inputRefs.current[index] = el;
                      }}
                      type="number"
                      inputMode="decimal"
                      enterKeyHint={
                        index < criteria.length - 1 ? "next" : "done"
                      }
                      min={1}
                      max={100}
                      step="any"
                      disabled={isReadOnly}
                      value={rawVal}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) =>
                        handleScoreChange(criterion.id, e.target.value)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          const nextInput = inputRefs.current[index + 1];
                          if (nextInput) {
                            nextInput.focus();
                          } else {
                            e.currentTarget.blur();
                          }
                        }
                      }}
                      aria-label={`${criterion.name} 分數（1 到 100）`}
                      aria-invalid={Boolean(errorMsg)}
                      className={`w-full h-12 md:h-14 rounded-xl border text-center text-2xl md:text-3xl font-extrabold tabular-nums focus:outline-none focus:ring-2 transition-colors ${
                        isReadOnly
                          ? "bg-[var(--surface-muted)] border-[var(--border-default)] text-[var(--ink-muted)] cursor-not-allowed"
                          : errorMsg
                            ? "bg-[var(--surface-elevated)] border-rose-500 text-rose-600 focus:ring-rose-500"
                            : "bg-[var(--surface-elevated)] border-[var(--border-strong)] text-[var(--ink-primary)] focus:ring-[var(--judge-accent)] focus:border-[var(--judge-accent)]"
                      }`}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => handleStep(criterion.id, 1)}
                    disabled={isReadOnly || sliderVal >= 100}
                    aria-label={`${criterion.name} 加 1 分`}
                    className="w-12 h-12 md:w-14 md:h-14 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-muted)] active:scale-95 text-[var(--ink-primary)] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed shrink-0 transition-[background-color,transform]"
                  >
                    <Plus className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>

                {/* Expanded Touch-Friendly Slider with Active Amber Fill */}
                <div className="space-y-1">
                  <div className="py-3 flex items-center">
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
                      style={{
                        ["--slider-pct" as string]: `${sliderPct}%`,
                      }}
                      aria-label={`${criterion.name} 滑桿`}
                      className="judge-slider w-full"
                    />
                  </div>
                  <div className="flex justify-between text-xs font-medium px-0.5 text-[var(--ink-muted)]">
                    <span>1 分</span>
                    <span>50 分</span>
                    <span>100 分</span>
                  </div>
                </div>

                {errorMsg && !isReadOnly && (
                  <div
                    role="alert"
                    className="mt-2.5 flex items-center gap-1.5 text-xs font-semibold text-rose-600"
                  >
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{errorMsg}</span>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      </main>

      {/* Bottom Total & Submit Bar (sticky inside embedded Split View; fixed on mobile/portrait) */}
      <footer
        className={
          embedded
            ? "shrink-0 sticky bottom-0 z-40 bg-[var(--surface-elevated)]/95 backdrop-blur-md border-t border-[var(--border-default)] shadow-[0_-4px_20px_rgba(13,13,15,0.06)]"
            : "fixed bottom-0 inset-x-0 z-40 bg-[var(--surface-elevated)]/95 backdrop-blur-md border-t border-[var(--border-default)] shadow-[0_-4px_24px_rgba(13,13,15,0.08)]"
        }
      >
        <div
          className={`max-w-3xl mx-auto flex items-center justify-between gap-4 ${
            embedded
              ? "px-5 py-3.5"
              : "pt-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))] sm:px-6"
          }`}
        >
          <div aria-live="polite">
            <div className="text-xs font-semibold text-[var(--ink-muted)]">
              即時加權總分
            </div>
            <div className="text-2xl sm:text-3xl font-extrabold tabular-nums text-[var(--brand-accent-ink)]">
              {engineResult ? `${engineResult.weightedTotal.toFixed(2)} 分` : "--"}
            </div>
          </div>

          {lockedSubmission ? (
            hasNextPending ? (
              <button
                type="button"
                onClick={onNextPending}
                className="h-12 px-5 sm:px-6 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <span>評分下一位待評</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            ) : (
              <div
                className={`inline-flex items-center gap-2 px-5 h-12 rounded-xl font-bold text-sm sm:text-base border ${
                  darkMode
                    ? "bg-emerald-950/60 text-emerald-200 border-emerald-500/40"
                    : "bg-emerald-100 text-emerald-900 border-emerald-300"
                }`}
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>已評分鎖定</span>
              </div>
            )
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
              className="h-12 px-6 sm:px-8 rounded-xl bg-[var(--judge-accent)] hover:bg-[var(--judge-accent-hover)] text-[var(--judge-on-accent)] font-bold text-base flex items-center justify-center gap-2 shadow-sm disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>{checkingStatus ? "檢查組別狀態..." : "確認送出"}</span>
            </button>
          )}
        </div>
      </footer>

      {/* Two-step Confirmation Modal (with Dark Mode Parity) */}
      <ConfirmSubmitModal
        open={modalOpen}
        isSubmitting={isSubmitting}
        submitError={submitError}
        group={group}
        participant={participant}
        judgeCode={judgeCode}
        scoreLines={modalLines}
        weightedTotal={engineResult?.weightedTotal ?? 0}
        darkMode={darkMode}
        onCancel={() => {
          if (!isSubmitting) setModalOpen(false);
        }}
        onConfirm={handleConfirmSubmit}
      />
    </div>
  );
}
