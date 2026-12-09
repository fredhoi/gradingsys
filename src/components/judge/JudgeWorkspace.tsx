"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Lock,
  LogOut,
  RefreshCw,
  Sparkles,
  Users,
  AlertTriangle,
  Radio,
  ListOrdered,
  Trophy,
} from "lucide-react";
import type { CompetitionGroupRow } from "@/types/database";
import {
  fetchCompetitionGroups,
  fetchJudgeGroupBundle,
  isSupabaseConfigured,
  resolveWebhookUrl,
  saveWebhookUrl,
  subscribeToJudgeGroupsRealtime,
  type JudgeGroupBundle,
  type LockedSubmissionView,
} from "./judgeClient";
import { JudgeEntryGate } from "./JudgeEntryGate";
import { ScoringForm } from "./ScoringForm";

const JUDGE_CODE_STORAGE_KEY = "gradingsys_judge_code_v1";

type FilterMode = "all" | "pending" | "locked";

export function JudgeWorkspace() {
  const searchParams = useSearchParams();

  const queryJudge =
    searchParams.get("judge") ??
    searchParams.get("judgeCode") ??
    searchParams.get("code") ??
    "";
  const queryGroup =
    searchParams.get("groupId") ?? searchParams.get("group") ?? "";
  const queryWebhook = searchParams.get("webhook") ?? "";

  const [judgeCode, setJudgeCode] = useState<string>("");
  const [hydrated, setHydrated] = useState(false);

  const [groups, setGroups] = useState<CompetitionGroupRow[]>([]);
  const [groupsInitialized, setGroupsInitialized] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");
  const [bundle, setBundle] = useState<JudgeGroupBundle | null>(null);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [loadingBundle, setLoadingBundle] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedParticipantId, setSelectedParticipantId] = useState<
    string | null
  >(null);
  const [filterMode, setFilterMode] = useState<FilterMode>("all");

  const supabaseReady = isSupabaseConfigured();

  // Initialize judgeCode & optional webhook from URL or localStorage
  useEffect(() => {
    if (queryWebhook.trim()) {
      saveWebhookUrl(queryWebhook);
    }

    const fromUrl = queryJudge.trim();
    if (fromUrl) {
      setJudgeCode(fromUrl);
      window.localStorage.setItem(JUDGE_CODE_STORAGE_KEY, fromUrl);
    } else {
      const saved = window.localStorage.getItem(JUDGE_CODE_STORAGE_KEY)?.trim();
      if (saved) {
        setJudgeCode(saved);
      }
    }
    setHydrated(true);
  }, [queryJudge, queryWebhook]);

  const loadGroups = useCallback(
    async (code: string, options?: { silent?: boolean }) => {
      if (!code) return;
      if (!options?.silent) {
        setLoadingGroups(true);
      }
      if (!options?.silent) {
        setErrorMsg(null);
      }
      try {
        const list = await fetchCompetitionGroups(code);
        setGroups(list);
        setGroupsInitialized(true);

        const openList = list.filter((g) => g.status === "active");
        setSelectedGroupId((prev) => {
          if (openList.length === 0) return "";
          if (openList.length === 1) return openList[0].id;
          if (prev && openList.some((g) => g.id === prev)) return prev;
          if (queryGroup) {
            const matched = openList.find(
              (g) =>
                g.id === queryGroup ||
                g.group_name.toLowerCase() === queryGroup.toLowerCase()
            );
            if (matched) return matched.id;
          }
          return openList[0].id;
        });
      } catch (err) {
        setGroupsInitialized(true);
        if (!options?.silent) {
          setErrorMsg(
            err instanceof Error ? err.message : "無法載入比賽組別，請稍後再試。"
          );
        }
      } finally {
        if (!options?.silent) {
          setLoadingGroups(false);
        }
      }
    },
    [queryGroup]
  );

  useEffect(() => {
    if (!hydrated || !judgeCode) return;
    void loadGroups(judgeCode);

    const unsubscribe = subscribeToJudgeGroupsRealtime(() => {
      void loadGroups(judgeCode, { silent: true });
    });

    return () => {
      unsubscribe();
    };
  }, [hydrated, judgeCode, loadGroups]);

  const orderedGroups = useMemo(() => {
    return [...groups].sort((a, b) => {
      const orderDiff = Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0);
      if (orderDiff !== 0) return orderDiff;
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    });
  }, [groups]);

  const openGroups = useMemo(
    () => orderedGroups.filter((g) => g.status === "active"),
    [orderedGroups]
  );

  const groupOrderMap = useMemo(
    () => new Map(orderedGroups.map((g, idx) => [g.id, idx + 1])),
    [orderedGroups]
  );

  const selectedGroup = useMemo(() => {
    if (openGroups.length === 0) return null;
    if (openGroups.length === 1) return openGroups[0];
    return openGroups.find((g) => g.id === selectedGroupId) ?? openGroups[0];
  }, [openGroups, selectedGroupId]);

  const loadBundle = useCallback(
    async (group: CompetitionGroupRow, code: string) => {
      setLoadingBundle(true);
      setErrorMsg(null);
      try {
        const nextBundle = await fetchJudgeGroupBundle(group, code);
        setBundle(nextBundle);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "無法載入組別參賽者與評分標準。"
        );
      } finally {
        setLoadingBundle(false);
      }
    },
    []
  );

  const activeGroupId = selectedGroup?.id ?? "";

  useEffect(() => {
    setSelectedParticipantId(null);
    if (!selectedGroup || !judgeCode) {
      setBundle(null);
      return;
    }

    void loadBundle(selectedGroup, judgeCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGroupId, judgeCode, loadBundle]);

  const handleEnterJudge = (code: string) => {
    const trimmed = code.trim();
    setJudgeCode(trimmed);
    window.localStorage.setItem(JUDGE_CODE_STORAGE_KEY, trimmed);
    setSelectedParticipantId(null);
    setGroupsInitialized(false);
  };

  const handleSwitchJudge = () => {
    window.localStorage.removeItem(JUDGE_CODE_STORAGE_KEY);
    setJudgeCode("");
    setSelectedParticipantId(null);
    setSelectedGroupId("");
    setBundle(null);
    setGroups([]);
    setGroupsInitialized(false);
  };

  const handleLockedSubmission = (submission: LockedSubmissionView) => {
    setBundle((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        submissionsByParticipant: {
          ...prev.submissionsByParticipant,
          [submission.participantId]: submission,
        },
      };
    });
  };

  // Compute progress & filtered list
  const participants = bundle?.participants ?? [];
  const submissionsMap = bundle?.submissionsByParticipant ?? {};

  const scoredCount = useMemo(
    () =>
      participants.filter((p) => Boolean(submissionsMap[p.id])).length,
    [participants, submissionsMap]
  );

  const filteredParticipants = useMemo(() => {
    if (filterMode === "all") return participants;
    if (filterMode === "locked") {
      return participants.filter((p) => Boolean(submissionsMap[p.id]));
    }
    return participants.filter((p) => !submissionsMap[p.id]);
  }, [participants, submissionsMap, filterMode]);

  const selectedParticipant = useMemo(
    () =>
      participants.find((p) => p.id === selectedParticipantId) ?? null,
    [participants, selectedParticipantId]
  );

  const nextPendingParticipant = useMemo(() => {
    if (!selectedParticipant) return null;
    const currentIdx = participants.findIndex(
      (p) => p.id === selectedParticipant.id
    );
    const afterCurrent = participants
      .slice(currentIdx + 1)
      .find((p) => !submissionsMap[p.id]);
    if (afterCurrent) return afterCurrent;
    return (
      participants.find(
        (p) => p.id !== selectedParticipant.id && !submissionsMap[p.id]
      ) ?? null
    );
  }, [participants, selectedParticipant, submissionsMap]);

  if (!hydrated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm font-medium">
        載入評審介面中...
      </div>
    );
  }

  if (!judgeCode) {
    return <JudgeEntryGate onEnter={handleEnterJudge} />;
  }

  if (!groupsInitialized && loadingGroups) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-900 text-slate-200 text-sm font-medium">
        <RefreshCw className="w-6 h-6 animate-spin text-amber-400" />
        <span>正在同步賽程與開放組別狀態...</span>
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // 狀況 A：目前沒有任何組別開放評分 (openGroups.length === 0)
  // 若已有建立組別且全部皆為「已結算 (settled)」，顯示「比賽圓滿結束頁面」；
  // 否則顯示專屬「等待開放評分」全螢幕等待頁面。
  // --------------------------------------------------------------------------
  if (openGroups.length === 0) {
    const allGroupsSettled =
      orderedGroups.length > 0 &&
      orderedGroups.every((g) => g.status === "settled");

    return (
      <div
        className={`min-h-screen flex flex-col text-white ${
          allGroupsSettled
            ? "bg-gradient-to-b from-slate-900 via-emerald-950/60 to-slate-950"
            : "bg-gradient-to-b from-slate-900 via-slate-900 to-indigo-950"
        }`}
      >
        <header className="border-b border-slate-800/80 bg-slate-950/60 backdrop-blur">
          <div className="max-w-2xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                才藝比賽評審端
              </div>
              <div className="text-base sm:text-lg font-bold flex items-center gap-2">
                <span>評審：{judgeCode}</span>
                {!supabaseReady && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400/20 text-amber-200 text-[11px] font-semibold">
                    <Sparkles className="w-3 h-3" />
                    Demo
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loadGroups(judgeCode)}
                aria-label="重新整理"
                className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                <RefreshCw
                  className={`w-4 h-4 ${loadingGroups ? "animate-spin" : ""}`}
                />
              </button>
              <button
                type="button"
                onClick={handleSwitchJudge}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>切換評審</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-8 flex flex-col justify-center space-y-6">
          {errorMsg && (
            <div className="rounded-2xl bg-rose-500/15 border border-rose-500/40 p-4 flex items-start gap-2.5 text-sm text-rose-200">
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">連線提醒</div>
                <div className="mt-0.5">{errorMsg}</div>
              </div>
            </div>
          )}

          {allGroupsSettled ? (
            <section
              role="status"
              data-testid="judge-completion-screen"
              className="rounded-3xl bg-slate-900/85 border border-emerald-500/35 p-6 sm:p-8 text-center space-y-5 shadow-2xl"
            >
              <div className="relative inline-flex items-center justify-center w-20 h-20 rounded-3xl bg-gradient-to-br from-emerald-500/25 to-amber-400/20 border border-emerald-400/40 mx-auto shadow-lg">
                <Trophy className="w-10 h-10 text-amber-300" />
                <span className="absolute -bottom-1.5 -right-1.5 inline-flex items-center justify-center w-7 h-7 rounded-full bg-emerald-500 text-slate-950 shadow">
                  <CheckCircle2 className="w-4 h-4" />
                </span>
              </div>

              <div className="space-y-3">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-xs font-bold">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>賽事圓滿落幕 · 全數組別已結算</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                  所有組別評分已全數完結
                </h1>
                <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-lg mx-auto">
                  感謝{" "}
                  <span className="font-mono font-bold text-amber-300">
                    {judgeCode}
                  </span>{" "}
                  老師的專業評審與辛勞付出，所有評分數據已安全同步並完成結算，您現在可以安心關閉此頁面。
                </p>
              </div>

              <div className="pt-1 flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-400">
                <Radio className="w-3.5 h-3.5 text-emerald-400" />
                <span>即時同步待機中（若管理員解除結算將自動切換）</span>
              </div>
            </section>
          ) : (
            <section
              role="status"
              data-testid="judge-waiting-screen"
              className="rounded-3xl bg-slate-900/80 border border-slate-700/80 p-6 sm:p-8 text-center space-y-5 shadow-2xl"
            >
              <div className="relative inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-amber-400/15 border border-amber-400/30 mx-auto">
                <Clock className="w-8 h-8 text-amber-300 animate-pulse" />
              </div>

              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-xs font-bold">
                  <Radio className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
                  <span>目前評審：{judgeCode} · 即時連線等待中</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                  等待開放評分
                </h1>
                <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-md mx-auto">
                  比賽尚未開始或下一組準備中，系統將於管理員開放評分後自動進入
                </p>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => void loadGroups(judgeCode)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-bold transition shadow cursor-pointer"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${loadingGroups ? "animate-spin" : ""}`}
                  />
                  立即檢查開放狀態
                </button>
              </div>
            </section>
          )}

          {/* Schedule Progress / Completion Overview List (不含分數與排名) */}
          <section className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-200">
                <ListOrdered className="w-4 h-4 text-amber-300" />
                <span>
                  {allGroupsSettled ? "賽程完結總覽" : "各組賽程順序與狀態"}
                </span>
              </div>
              <span className="text-xs text-slate-400">
                共 {orderedGroups.length} 組
              </span>
            </div>

            {orderedGroups.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 text-center text-xs text-slate-400">
                管理員尚未建立比賽組別，請稍候。
              </div>
            ) : (
              <div className="space-y-2">
                {orderedGroups.map((g, idx) => (
                  <div
                    key={g.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-950/70 border border-slate-800"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-800 text-amber-300 font-mono text-xs font-bold shrink-0">
                        第 {idx + 1} 組
                      </span>
                      <span className="text-sm font-semibold text-white truncate">
                        {g.group_name}
                      </span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold shrink-0 ${
                        g.status === "settled"
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                          : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                      }`}
                    >
                      {g.status === "settled" ? (
                        <>
                          <CheckCircle2 className="w-3 h-3" />
                          已結算
                        </>
                      ) : (
                        <>
                          <Clock className="w-3 h-3" />
                          準備中
                        </>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </main>
      </div>
    );
  }

  // If a participant is selected and group is open, render the ScoringForm with sticky anti-error banner
  if (selectedParticipant && bundle && selectedGroup) {
    return (
      <ScoringForm
        key={selectedParticipant.id}
        group={bundle.group}
        criteria={bundle.criteria}
        participant={selectedParticipant}
        judgeCode={judgeCode}
        webhookUrl={resolveWebhookUrl(queryWebhook)}
        lockedSubmission={submissionsMap[selectedParticipant.id] ?? null}
        hasNextPending={Boolean(nextPendingParticipant)}
        onBack={() => {
          setSelectedParticipantId(null);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        onLocked={handleLockedSubmission}
        onNextPending={() => {
          if (nextPendingParticipant) {
            setSelectedParticipantId(nextPendingParticipant.id);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }
        }}
      />
    );
  }

  const totalCount = participants.length;
  const progressPct =
    totalCount > 0 ? Math.round((scoredCount / totalCount) * 100) : 0;
  const isSingleOpenLocked = openGroups.length === 1;

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 bg-slate-900 text-white shadow-md">
        <div className="max-w-3xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              才藝比賽評審端
            </div>
            <div className="text-lg font-bold flex items-center gap-2">
              <span>評審：{judgeCode}</span>
              {!supabaseReady && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400/20 text-amber-200 text-[11px] font-semibold">
                  <Sparkles className="w-3 h-3" />
                  Demo
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void loadGroups(judgeCode);
                if (selectedGroup) {
                  void loadBundle(selectedGroup, judgeCode);
                }
              }}
              aria-label="重新整理"
              className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${
                  loadingGroups || loadingBundle ? "animate-spin" : ""
                }`}
              />
            </button>
            <button
              type="button"
              onClick={handleSwitchJudge}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>切換評審</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-5 space-y-5">
        {errorMsg && (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex items-start gap-2.5 text-sm text-rose-800">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">資料載入提醒</div>
              <div className="mt-0.5">{errorMsg}</div>
            </div>
          </div>
        )}

        {/* 狀況 B（唯一開放組別自動鎖定）vs 狀況 C（2 組以上開放組別切換） */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
          {isSingleOpenLocked && selectedGroup ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-900 text-amber-300 font-mono text-xs font-bold">
                  第 {groupOrderMap.get(selectedGroup.id) ?? 1} 組
                </span>
                <h2 className="text-lg font-bold text-slate-900">
                  {selectedGroup.group_name}
                </h2>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                <Radio className="w-3 h-3 text-emerald-600 animate-pulse" />
                目前開放評分（已自動鎖定）
              </span>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-700">
                  選擇評分組別（僅顯示已開放組別，共 {openGroups.length} 組）
                </span>
                {selectedGroup && (
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                    開放評分中
                  </span>
                )}
              </div>

              {/* 僅限於開放組別之間的切換按鈕 */}
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="開放組別切換">
                {openGroups.map((g) => {
                  const isCurrent = selectedGroup?.id === g.id;
                  const orderNum = groupOrderMap.get(g.id) ?? 1;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      role="tab"
                      aria-selected={isCurrent}
                      onClick={() => {
                        if (selectedGroup?.id !== g.id) {
                          setSelectedGroupId(g.id);
                          setSelectedParticipantId(null);
                        }
                      }}
                      className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                        isCurrent
                          ? "bg-indigo-600 text-white shadow-sm"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200"
                      }`}
                    >
                      <span
                        className={`px-1.5 py-0.5 rounded text-[11px] font-mono ${
                          isCurrent
                            ? "bg-indigo-500 text-white"
                            : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        第 {orderNum} 組
                      </span>
                      <span>{g.group_name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Group Unified Criteria Preview */}
          {bundle && bundle.criteria.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="text-xs font-semibold text-slate-500">
                本組統一評分標準（全組一致）：
              </div>
              <div className="flex flex-wrap gap-1.5">
                {bundle.criteria.map((c) => (
                  <span
                    key={c.id}
                    className="inline-flex items-center px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 text-xs font-semibold"
                  >
                    {c.name} {Number(c.weight)}%
                  </span>
                ))}
              </div>
              {bundle.criteria.some((c) => Boolean(c.description?.trim())) && (
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-1.5">
                  {bundle.criteria
                    .filter((c) => Boolean(c.description?.trim()))
                    .map((c) => (
                      <div
                        key={`desc-${c.id}`}
                        className="text-xs text-slate-700 leading-relaxed whitespace-pre-line break-words"
                      >
                        <span className="font-bold text-slate-900">
                          {c.name}（{Number(c.weight)}%）：
                        </span>
                        <span>{c.description?.trim()}</span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Progress Card */}
        {bundle && (
          <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                <Users className="w-4 h-4 text-indigo-600" />
                <span>評分進度</span>
              </div>
              <span className="text-sm font-extrabold text-indigo-700 tabular-nums">
                已完成 {scoredCount} / {totalCount} 位（{progressPct}%）
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-indigo-600 rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Filter Pills */}
            <div className="mt-4 flex gap-2">
              {(
                [
                  { id: "all", label: `全部 (${totalCount})` },
                  { id: "pending", label: `待評分 (${totalCount - scoredCount})` },
                  { id: "locked", label: `已評分 (${scoredCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                    filterMode === tab.id
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Participants List */}
        {bundle && (
          <section className="space-y-3" aria-label="參賽者名單">
            {filteredParticipants.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                此篩選條件下沒有參賽者。
              </div>
            ) : (
              filteredParticipants.map((participant) => {
                const locked = submissionsMap[participant.id] ?? null;
                return (
                  <button
                    key={participant.id}
                    type="button"
                    onClick={() => {
                      setSelectedParticipantId(participant.id);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className={`w-full text-left rounded-2xl border p-4 transition-all flex items-center justify-between gap-3 cursor-pointer ${
                      locked
                        ? "bg-emerald-50/50 border-emerald-200 hover:border-emerald-300"
                        : "bg-white border-slate-200 hover:border-indigo-400 hover:shadow-sm active:scale-[0.99]"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-slate-900 text-white text-xs font-bold">
                          {participant.participant_code}
                        </span>
                        {locked ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                            <Lock className="w-3 h-3" />
                            已評分 (Locked)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
                            <Clock className="w-3 h-3" />
                            待評分
                          </span>
                        )}
                      </div>

                      <div className="text-base sm:text-lg font-bold text-slate-900 truncate">
                        {participant.name_or_class}
                      </div>
                      <div className="text-sm text-slate-600 truncate mt-0.5">
                        {participant.performance_item}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {locked ? (
                        <div className="text-right">
                          <div className="text-[11px] font-semibold text-emerald-700 flex items-center justify-end gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            總分
                          </div>
                          <div className="text-lg font-extrabold text-emerald-800 tabular-nums">
                            {locked.weightedTotal.toFixed(2)}
                          </div>
                        </div>
                      ) : (
                        <span className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs sm:text-sm font-bold">
                          評分
                        </span>
                      )}
                      <ChevronRight className="w-5 h-5 text-slate-400" />
                    </div>
                  </button>
                );
              })
            )}
          </section>
        )}
      </main>
    </div>
  );
}
