"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Trophy,
  Lock,
  CheckCircle2,
  Clock,
  RefreshCw,
  Send,
  TestTube2,
  Sparkles,
  AlertCircle,
  Sheet,
  RotateCcw,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { AdminConfirmModal } from "./AdminConfirmModal";
import {
  roundToTwoDecimals,
  settleGroup,
  type GroupSettlementResult,
} from "@/lib/scoringEngine";
import type {
  CompetitionGroupRow,
  GroupCriterionRow,
  GroupJudgeRow,
  ParticipantRow,
  ScoreItemRow,
  ScoreSubmissionRow,
  SettlementResultRow,
  SpecialAwardRow,
  SettleGroupWebhookResultItem,
} from "@/types/database";
import {
  loadSavedWebhookUrl,
  saveWebhookUrl,
  sendSettleGroupWebhook,
  testGoogleSheetsWebhook,
} from "./webhookClient";

interface MonitoringAndSettlePanelProps {
  mode: "supabase" | "demo";
  globalJudgeCount: number;
  group: CompetitionGroupRow;
  criteria: GroupCriterionRow[];
  specialAwards: SpecialAwardRow[];
  participants: ParticipantRow[];
  judges: GroupJudgeRow[];
  submissions: ScoreSubmissionRow[];
  scoreItems: ScoreItemRow[];
  settlementResults: SettlementResultRow[];
  onRefresh: () => Promise<void>;
  onPersistSettlement: (
    rows: Omit<SettlementResultRow, "id" | "settled_at">[]
  ) => Promise<void>;
  onLoadWebhookUrl?: () => Promise<string>;
  onSaveWebhookUrl?: (url: string) => Promise<void>;
  onSimulateScore?: (judgeId: string, participantId: string) => Promise<void>;
  onResetJudgeProgress?: (judgeId: string) => Promise<void>;
}

export function MonitoringAndSettlePanel({
  mode,
  globalJudgeCount,
  group,
  criteria,
  specialAwards,
  participants,
  judges,
  submissions,
  scoreItems,
  settlementResults,
  onRefresh,
  onPersistSettlement,
  onLoadWebhookUrl,
  onSaveWebhookUrl,
  onSimulateScore,
  onResetJudgeProgress,
}: MonitoringAndSettlePanelProps) {
  const [autoSettle, setAutoSettle] = useState(false);
  const [settling, setSettling] = useState(false);
  const [settleError, setSettleError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [pendingResetJudge, setPendingResetJudge] =
    useState<GroupJudgeRow | null>(null);
  const [resettingJudge, setResettingJudge] = useState(false);
  const [resetJudgeError, setResetJudgeError] = useState<string | null>(null);

  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookExpanded, setWebhookExpanded] = useState(false);
  const [webhookStatus, setWebhookStatus] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [syncingWebhook, setSyncingWebhook] = useState(false);
  const autoSettledGroupRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const localOrEnv = loadSavedWebhookUrl();
    setWebhookUrl(localOrEnv);
    if (onLoadWebhookUrl) {
      void onLoadWebhookUrl().then((dbUrl) => {
        if (!cancelled && dbUrl) {
          setWebhookUrl(dbUrl);
          saveWebhookUrl(dbUrl);
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [onLoadWebhookUrl]);

  const submissionMap = useMemo(() => {
    const map = new Map<string, ScoreSubmissionRow>();
    for (const s of submissions) {
      map.set(`${s.participant_id}::${s.judge_id}`, s);
    }
    return map;
  }, [submissions]);

  const activeJudges = useMemo(
    () => judges.filter((j) => j.status !== "revoked"),
    [judges]
  );

  const denominatorJudges = Math.max(globalJudgeCount, activeJudges.length);
  const totalCells = participants.length * denominatorJudges;
  const completedCells = useMemo(() => {
    let count = 0;
    for (const p of participants) {
      for (const j of activeJudges) {
        if (submissionMap.has(`${p.id}::${j.id}`)) count++;
      }
    }
    return count;
  }, [participants, activeJudges, submissionMap]);

  const completedJudgesCount = useMemo(() => {
    if (participants.length === 0) return 0;
    return activeJudges.filter((j) =>
      participants.every((p) => submissionMap.has(`${p.id}::${j.id}`))
    ).length;
  }, [activeJudges, participants, submissionMap]);

  const allCompleted = totalCells > 0 && completedCells === totalCells;

  const computeAndSaveSettlement = async () => {
    setSettleError(null);
    setSettling(true);
    try {
      const criterionById = new Map(criteria.map((c) => [c.id, c]));
      const judgeById = new Map(judges.map((j) => [j.id, j]));
      const itemsBySubmission = new Map<string, ScoreItemRow[]>();
      for (const item of scoreItems) {
        const list = itemsBySubmission.get(item.submission_id) ?? [];
        list.push(item);
        itemsBySubmission.set(item.submission_id, list);
      }

      const expectedCriterionNames = criteria.map((c) => c.name.trim());
      const missingDetails: string[] = [];

      const participantInputs = participants.map((p) => {
        const pSubmissions = submissions
          .filter((s) => s.participant_id === p.id)
          .map((s) => {
            const judgeCode = judgeById.get(s.judge_id)?.judge_code ?? s.judge_id;
            const items = itemsBySubmission.get(s.id) ?? [];
            const mappedScores = items.map((si) => ({
              name: (criterionById.get(si.criterion_id)?.name ?? si.criterion_name).trim(),
              score: Number(si.score),
            }));
            const presentNames = new Set(mappedScores.map((ms) => ms.name));
            const missingNames = expectedCriterionNames.filter(
              (cName) => !presentNames.has(cName)
            );
            if (missingNames.length > 0 && missingDetails.length < 5) {
              missingDetails.push(
                `${judgeCode} 對「${p.participant_code} - ${p.name_or_class}」缺少項目「${missingNames.join("、")}」`
              );
            }
            return {
              judgeId: judgeCode,
              scores: mappedScores,
            };
          });

        return {
          participantId: p.participant_code,
          participantName: p.name_or_class,
          performanceItem: p.performance_item,
          submissions: pSubmissions,
          adminBonuses: p.admin_bonuses ?? [],
          isOvertime: Boolean(p.is_overtime),
        };
      });

      if (missingDetails.length > 0) {
        throw new Error(
          `部分評分明細資料不完整（已載入 ${scoreItems.length} 筆明細，共 ${submissions.length} 筆評分）：${missingDetails.join("；")}。請先點擊「重新整理」，若仍缺漏請退回該評審重評。`
        );
      }

      const engineResult: GroupSettlementResult = settleGroup({
        groupName: group.group_name,
        criteria: criteria.map((c) => ({ name: c.name, weight: Number(c.weight) })),
        specialAwards: specialAwards
          .map((a) => ({
            awardName: a.award_name,
            criterionName: criterionById.get(a.criterion_id)?.name ?? "",
          }))
          .filter((a) => a.criterionName !== ""),
        participants: participantInputs,
      });

      const participantIdByCode = new Map(
        participants.map((p) => [p.participant_code, p.id])
      );

      const rowsToSave: Omit<SettlementResultRow, "id" | "settled_at">[] =
        engineResult.participants.map((res) => ({
          group_id: group.id,
          participant_id: participantIdByCode.get(res.participantId) ?? "",
          participant_code: res.participantId,
          participant_name: res.participantName,
          performance_item: res.performanceItem,
          judge_count: res.judgeCount,
          is_trimmed: res.isTrimmed,
          dropped_low: res.droppedLow,
          dropped_high: res.droppedHigh,
          judges_average: res.judgesAverage,
          admin_bonus_total: res.adminBonusTotal,
          admin_bonus_detail: res.adminBonusDetail,
          overtime_penalty: res.overtimePenalty,
          final_average: res.finalAverage,
          rank_number: res.rankNumber,
          rank_label: res.rank,
          awards: res.awards,
          criterion_averages: res.criterionAverages,
          judges_breakdown: res.judgesBreakdown,
        }));

      await onPersistSettlement(rowsToSave);

      // 若已設定 Google Sheets Webhook URL，結算後自動嘗試同步
      if (webhookUrl.trim()) {
        const hookRes = await sendSettleGroupWebhook(
          webhookUrl,
          group.group_name,
          engineResult.googleSheetsResults
        );
        setWebhookStatus({
          type: hookRes.ok ? "ok" : "err",
          text: hookRes.message,
        });
      }
    } catch (err) {
      setSettleError(err instanceof Error ? err.message : "結算失敗。");
    } finally {
      setSettling(false);
    }
  };

  useEffect(() => {
    if (
      autoSettle &&
      allCompleted &&
      group.status === "active" &&
      !settling &&
      autoSettledGroupRef.current !== group.id
    ) {
      autoSettledGroupRef.current = group.id;
      void computeAndSaveSettlement();
    }
  });

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleTestWebhook = async () => {
    saveWebhookUrl(webhookUrl);
    if (onSaveWebhookUrl) {
      await onSaveWebhookUrl(webhookUrl).catch(() => {});
    }
    setTestingWebhook(true);
    setWebhookStatus(null);
    const res = await testGoogleSheetsWebhook(webhookUrl);
    setWebhookStatus({ type: res.ok ? "ok" : "err", text: res.message });
    setTestingWebhook(false);
  };

  const handleSyncSettlementToSheets = async () => {
    if (settlementResults.length === 0) return;
    saveWebhookUrl(webhookUrl);
    if (onSaveWebhookUrl) {
      await onSaveWebhookUrl(webhookUrl).catch(() => {});
    }
    setSyncingWebhook(true);
    setWebhookStatus(null);

    const judgeById = new Map(judges.map((j) => [j.id, j]));
    const participantById = new Map(participants.map((p) => [p.id, p]));

    const payloadRows: SettleGroupWebhookResultItem[] = settlementResults.map(
      (r) => {
        const judgeScoresBreakdown: Record<string, number> = {};
        const pSubmissions = submissions
          .filter((s) => s.participant_id === r.participant_id)
          .sort((a, b) => {
            const codeA = judgeById.get(a.judge_id)?.judge_code ?? a.judge_id;
            const codeB = judgeById.get(b.judge_id)?.judge_code ?? b.judge_id;
            return codeA.localeCompare(codeB);
          });
        for (const sub of pSubmissions) {
          const jCode = judgeById.get(sub.judge_id)?.judge_code ?? sub.judge_id;
          judgeScoresBreakdown[`[評審] ${jCode}`] = roundToTwoDecimals(
            Number(sub.weighted_total)
          );
        }

        const criteriaAveragesBreakdown: Record<string, number> = {};
        const rawCritAvgs = r.criterion_averages ?? {};
        for (const c of criteria) {
          if (Object.prototype.hasOwnProperty.call(rawCritAvgs, c.name)) {
            criteriaAveragesBreakdown[`[項目均分] ${c.name}`] =
              roundToTwoDecimals(Number(rawCritAvgs[c.name]));
          }
        }
        for (const [cName, val] of Object.entries(rawCritAvgs)) {
          const key = `[項目均分] ${cName}`;
          if (!Object.prototype.hasOwnProperty.call(criteriaAveragesBreakdown, key)) {
            criteriaAveragesBreakdown[key] = roundToTwoDecimals(Number(val));
          }
        }

        const adminBonusesBreakdown: Record<string, number> = {};
        const pRecord = participantById.get(r.participant_id);
        for (const bonus of pRecord?.admin_bonuses ?? []) {
          const bName = bonus.name?.trim();
          if (!bName || !Number.isFinite(Number(bonus.points))) continue;
          const key = `[行政加分] ${bName}`;
          adminBonusesBreakdown[key] = roundToTwoDecimals(
            (adminBonusesBreakdown[key] ?? 0) + Number(bonus.points)
          );
        }

        return {
          participantId: r.participant_code ?? "",
          participantNumber: r.participant_code ?? "",
          participantName: r.participant_name ?? "",
          performanceItem: r.performance_item ?? "",
          judgesBreakdown: r.judges_breakdown ?? "",
          judgeScoresBreakdown,
          judgesAverage: r.judges_average ?? r.final_average ?? null,
          criteriaAveragesBreakdown,
          adminBonusTotal: Number(r.admin_bonus_total ?? 0),
          adminBonusDetail: r.admin_bonus_detail ?? "",
          adminBonusesBreakdown,
          overtimePenalty:
            Number(r.overtime_penalty ?? 0) > 0 ? -Number(r.overtime_penalty) : 0,
          finalAverage: r.final_average ?? null,
          rank: r.rank_label ?? "",
          awards: r.awards ?? [],
          award: (r.awards ?? []).join("、"),
        };
      }
    );

    const res = await sendSettleGroupWebhook(
      webhookUrl,
      group.group_name,
      payloadRows
    );
    setWebhookStatus({ type: res.ok ? "ok" : "err", text: res.message });
    setSyncingWebhook(false);
  };

  return (
    <div className="space-y-6">
      {/* 即時評分進度監控矩陣 */}
      <section className="bg-white border border-[var(--border-default)] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-emerald-600" aria-hidden="true" />
            <div>
              <h2 className="text-base font-bold text-[var(--ink-primary)]">
                即時評分進度矩陣（參賽者 × 評審）
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                完成進度：{completedCells} / {totalCells} 筆評分已鎖定 ·{" "}
                {completedJudgesCount} / {globalJudgeCount} 位評審已完成
                {allCompleted && "（全部完成！）"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-default)] text-xs text-[var(--ink-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={autoSettle}
                onChange={(e) => setAutoSettle(e.target.checked)}
                disabled={group.status === "settled"}
                className="rounded accent-[#E85D2A]"
              />
              全部評完自動結算
            </label>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--surface-muted)] hover:bg-[var(--border-default)] text-[var(--ink-primary)] text-xs font-semibold transition"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              重新整理
            </button>

            {group.status !== "settled" && (
              <button
                type="button"
                disabled={settling || submissions.length === 0}
                onClick={computeAndSaveSettlement}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-bold transition shadow"
              >
                <Trophy className="w-4 h-4" />
                {settling ? "結算中..." : "執行結算並公布榜單"}
              </button>
            )}
          </div>
        </div>

        {settleError && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{settleError}</span>
          </div>
        )}

        {participants.length === 0 || activeJudges.length === 0 ? (
          <div className="p-6 text-center rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-default)] text-xs text-[var(--ink-muted)]">
            請確認組別內已有參賽者名單且已產生評審席次。
          </div>
        ) : (
          <div className="overflow-x-auto border border-[var(--border-default)] rounded-xl bg-[var(--surface-subtle)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-white text-[var(--ink-secondary)] border-b border-[var(--border-default)]">
                <tr>
                  <th className="px-3.5 py-2.5 sticky left-0 bg-white z-10 min-w-[180px]">
                    參賽者
                  </th>
                  {activeJudges.map((j) => {
                    const judgeScoredCount = submissions.filter(
                      (s) => s.judge_id === j.id
                    ).length;
                    const isSettled = group.status === "settled";
                    return (
                      <th
                        key={j.id}
                        className="px-3 py-2.5 text-center font-mono min-w-[120px] align-top"
                      >
                        <div className="flex flex-col items-center gap-1.5">
                          <span>{j.judge_code}</span>
                          {onResetJudgeProgress &&
                            (judgeScoredCount > 0 || j.status === "completed") && (
                              <button
                                type="button"
                                disabled={isSettled}
                                onClick={() => {
                                  setResetJudgeError(null);
                                  setPendingResetJudge(j);
                                }}
                                title={
                                  isSettled
                                    ? "組別已結算，請先於組別紀錄管理解除結算"
                                    : `刪除 ${j.judge_code} 於此組別的評分並退回重評`
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/30 text-amber-700 text-[10px] font-sans font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition"
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                                重設／退回重評
                              </button>
                            )}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {participants.map((p) => (
                  <tr key={p.id} className="hover:bg-[var(--surface-subtle)]">
                    <td className="px-3.5 py-2.5 sticky left-0 bg-[var(--surface-subtle)] z-10 border-r border-[var(--border-default)]/70">
                      <div className="font-mono font-bold text-[var(--brand-accent-ink)]">
                        {p.participant_code} — {p.name_or_class}
                      </div>
                      <div className="text-[11px] text-[var(--ink-muted)] truncate max-w-[220px]">
                        {p.performance_item}
                      </div>
                      {((p.admin_bonuses?.length ?? 0) > 0 || p.is_overtime) && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {(p.admin_bonuses ?? []).length > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 font-mono text-[10px] font-semibold">
                              行政{" "}
                              {(() => {
                                const sum = (p.admin_bonuses ?? []).reduce(
                                  (a, b) => a + Number(b.points),
                                  0
                                );
                                return sum >= 0 ? `+${sum}` : sum;
                              })()}
                            </span>
                          )}
                          {p.is_overtime && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-700 font-mono text-[10px] font-semibold">
                              超時 -5
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    {activeJudges.map((j) => {
                      const sub = submissionMap.get(`${p.id}::${j.id}`);
                      if (sub) {
                        return (
                          <td key={j.id} className="px-3 py-2.5 text-center">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 font-mono font-semibold">
                              <Lock className="w-3 h-3" />
                              {Number(sub.weighted_total).toFixed(2)}
                            </span>
                          </td>
                        );
                      }

                      return (
                        <td key={j.id} className="px-3 py-2.5 text-center">
                          {mode === "demo" &&
                          group.status === "active" &&
                          onSimulateScore ? (
                            <button
                              type="button"
                              onClick={() => onSimulateScore(j.id, p.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--surface-muted)] hover:bg-[var(--brand-accent)] text-[var(--ink-secondary)] hover:text-white text-[11px] transition"
                              title="Demo 模式：點擊模擬此評審送出評分"
                            >
                              <Sparkles className="w-3 h-3" />
                              模擬送分
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[var(--border-default)] text-[var(--ink-muted)]">
                              <Clock className="w-3 h-3" />
                              待評分
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 結算排行榜結果 */}
      {settlementResults.length > 0 && (
        <section className="bg-white border border-[#E85D2A]/40 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Trophy className="w-5 h-5 text-amber-600" aria-hidden="true" />
              <div>
                <h2 className="text-base font-bold text-[var(--ink-primary)]">
                  結算榜單與獎項公布 — {group.group_name}
                </h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  N ≥ 3 自動去除最高與最低分；N ≤ 2 保留全部平均並標示未去極值
                </p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[var(--brand-accent-soft)] border border-[#E85D2A]/30 text-[var(--brand-accent-ink)] text-xs font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              歷史紀錄已永久保存
            </span>
          </div>

          <div className="overflow-x-auto border border-[var(--border-default)] rounded-xl bg-[var(--surface-subtle)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-white text-[var(--ink-secondary)] border-b border-[var(--border-default)]">
                <tr>
                  <th className="px-3.5 py-2.5">名次</th>
                  <th className="px-3.5 py-2.5">參賽者 / 表演項目</th>
                  <th className="px-3.5 py-2.5">各評審加權明細</th>
                  <th className="px-3.5 py-2.5 text-right">評審均分</th>
                  <th className="px-3.5 py-2.5 text-right">行政加分</th>
                  <th className="px-3.5 py-2.5 text-right">超時扣分</th>
                  <th className="px-3.5 py-2.5 text-right">最終總分</th>
                  <th className="px-3.5 py-2.5">獲得獎項</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {settlementResults.map((row) => (
                  <tr key={row.id} className="hover:bg-[var(--surface-subtle)]">
                    <td className="px-3.5 py-3 font-bold text-amber-700 whitespace-nowrap">
                      {row.rank_label}
                    </td>
                    <td className="px-3.5 py-3">
                      <div className="font-semibold text-[var(--ink-primary)]">
                        <span className="font-mono text-[var(--brand-accent-ink)] mr-1.5">
                          {row.participant_code}
                        </span>
                        {row.participant_name}
                      </div>
                      <div className="text-[11px] text-[var(--ink-muted)]">
                        {row.performance_item}
                      </div>
                    </td>
                    <td className="px-3.5 py-3 text-[var(--ink-secondary)] font-mono text-[11px]">
                      <div>{row.judges_breakdown || "—"}</div>
                      {row.judge_count > 0 && (
                        <div className="text-[var(--ink-muted)] mt-0.5">
                          {row.is_trimmed
                            ? `已去極值（最低 ${row.dropped_low} / 最高 ${row.dropped_high}）`
                            : `未去極值（有效評審 N=${row.judge_count} ≤ 2）`}
                        </div>
                      )}
                    </td>
                    <td className="px-3.5 py-3 text-right font-mono text-[var(--ink-primary)]">
                      {row.judges_average !== null
                        ? Number(row.judges_average).toFixed(2)
                        : "—"}
                    </td>
                    <td className="px-3.5 py-3 text-right font-mono">
                      {Number(row.admin_bonus_total ?? 0) !== 0 ? (
                        <div>
                          <span className="text-emerald-700 font-semibold">
                            {Number(row.admin_bonus_total) >= 0
                              ? `+${Number(row.admin_bonus_total)}`
                              : Number(row.admin_bonus_total)}
                          </span>
                          {row.admin_bonus_detail && (
                            <div className="text-[10px] text-[var(--ink-muted)]">
                              {row.admin_bonus_detail}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="px-3.5 py-3 text-right font-mono">
                      {Number(row.overtime_penalty ?? 0) > 0 ? (
                        <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-700 font-bold">
                          -{Number(row.overtime_penalty)}
                        </span>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="px-3.5 py-3 text-right font-mono font-bold text-base text-emerald-700">
                      {row.final_average !== null
                        ? Number(row.final_average).toFixed(2)
                        : "—"}
                    </td>
                    <td className="px-3.5 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {row.awards.length > 0 ? (
                          row.awards.map((award) => (
                            <span
                              key={award}
                              className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-800 font-semibold text-[11px]"
                            >
                              {award}
                            </span>
                          ))
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Google Sheets Webhook 精簡折疊列 */}
      <section className="bg-[var(--surface-elevated)] border border-[var(--border-default)] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <Sheet className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">
              Google Sheets 同步
            </h2>
            <span className="text-xs text-[var(--ink-muted)]">
              {webhookUrl.trim() ? "已設定 Webhook" : "尚未設定網址"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingWebhook || settlementResults.length === 0}
              onClick={handleSyncSettlementToSheets}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              {syncingWebhook ? "同步中..." : "同步結算結果"}
            </button>
            <button
              type="button"
              onClick={() => setWebhookExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-muted)] border border-[var(--border-default)] text-xs font-semibold text-[var(--ink-secondary)] transition-colors"
            >
              <span>設定網址</span>
              {webhookExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {webhookExpanded && (
          <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => {
                setWebhookUrl(e.target.value);
                saveWebhookUrl(e.target.value);
              }}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="flex-1 px-3.5 py-2 bg-[var(--surface-subtle)] border border-[var(--border-strong)] rounded-xl text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              type="button"
              disabled={testingWebhook}
              onClick={handleTestWebhook}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--surface-muted)] hover:bg-[var(--border-default)] disabled:opacity-50 text-[var(--ink-primary)] text-xs font-semibold transition-colors shrink-0"
            >
              <TestTube2 className="w-3.5 h-3.5" aria-hidden="true" />
              {testingWebhook ? "測試中..." : "測試連線"}
            </button>
          </div>
        )}

        {webhookStatus && (
          <div
            className={`px-3.5 py-2 rounded-xl border text-xs ${
              webhookStatus.type === "ok"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            {webhookStatus.text}
          </div>
        )}
      </section>

      {pendingResetJudge && onResetJudgeProgress && (
        <AdminConfirmModal
          open
          variant="warning"
          title="確認重設單一評審進度"
          confirmLabel="確認退回重評"
          busy={resettingJudge}
          error={resetJudgeError}
          description={
            <>
              確定要重設評審{" "}
              <strong className="text-[var(--ink-primary)] font-mono">
                {pendingResetJudge.judge_code}
              </strong>{" "}
              在組別{" "}
              <strong className="text-[var(--ink-primary)]">
                「{group.group_name}」
              </strong>{" "}
              的評分進度嗎？
            </>
          }
          warningText="系統將刪除該評審於此組別的所有已鎖定評分紀錄（score_submissions）與明細，並將進度狀態重設為未送出。該評審重新整理網頁後即可重新進行評分。"
          onCancel={() => !resettingJudge && setPendingResetJudge(null)}
          onConfirm={async () => {
            setResettingJudge(true);
            setResetJudgeError(null);
            try {
              await onResetJudgeProgress(pendingResetJudge.id);
              setPendingResetJudge(null);
            } catch (err) {
              setResetJudgeError(
                err instanceof Error ? err.message : "重設評審進度失敗。"
              );
            } finally {
              setResettingJudge(false);
            }
          }}
        />
      )}
    </div>
  );
}
