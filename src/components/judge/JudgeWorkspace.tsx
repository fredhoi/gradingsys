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
      setErrorMsg(null);
      try {
        const list = await fetchCompetitionGroups(code);
        setGroups(list);

        setSelectedGroupId((prev) => {
          if (prev && list.some((g) => g.id === prev)) return prev;
          if (queryGroup) {
            const matched = list.find(
              (g) =>
                g.id === queryGroup ||
                g.group_name.toLowerCase() === queryGroup.toLowerCase()
            );
            if (matched) return matched.id;
          }
          const firstActive = list.find((g) => g.status === "active");
          return firstActive?.id ?? list[0]?.id ?? "";
        });
      } catch (err) {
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

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? null,
    [groups, selectedGroupId]
  );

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

  useEffect(() => {
    if (!selectedGroup || !judgeCode) {
      setBundle(null);
      return;
    }

    if (selectedGroup.status === "draft") {
      setSelectedParticipantId(null);
      setBundle(null);
      setErrorMsg(null);
      return;
    }

    void loadBundle(selectedGroup, judgeCode);
  }, [selectedGroup, judgeCode, loadBundle]);

  const handleEnterJudge = (code: string) => {
    const trimmed = code.trim();
    setJudgeCode(trimmed);
    window.localStorage.setItem(JUDGE_CODE_STORAGE_KEY, trimmed);
    setSelectedParticipantId(null);
  };

  const handleSwitchJudge = () => {
    window.localStorage.removeItem(JUDGE_CODE_STORAGE_KEY);
    setJudgeCode("");
    setSelectedParticipantId(null);
    setBundle(null);
    setGroups([]);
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

  // If a participant is selected and group is not draft, render the ScoringForm with sticky anti-error banner
  if (
    selectedParticipant &&
    bundle &&
    selectedGroup &&
    selectedGroup.status !== "draft"
  ) {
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
                if (selectedGroup && selectedGroup.status !== "draft") {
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

        {/* Group Selector */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <label
              htmlFor="group-selector"
              className="text-sm font-bold text-slate-700"
            >
              選擇比賽組別
            </label>
            {selectedGroup && (
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  selectedGroup.status === "active"
                    ? "bg-emerald-100 text-emerald-800"
                    : selectedGroup.status === "draft"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-slate-200 text-slate-700"
                }`}
              >
                {selectedGroup.status === "active"
                  ? "開放評分中"
                  : selectedGroup.status === "draft"
                    ? "準備中（尚未開放）"
                    : "已結算鎖定（僅供檢視）"}
              </span>
            )}
          </div>

          {groups.length === 0 && !loadingGroups ? (
            <div className="text-sm text-slate-500 py-2">
              目前尚無比賽組別，請等待管理員建立並開啟組別。
            </div>
          ) : (
            <select
              id="group-selector"
              value={selectedGroupId}
              onChange={(e) => {
                setSelectedGroupId(e.target.value);
                setSelectedParticipantId(null);
              }}
              className="w-full h-12 px-3.5 rounded-xl border border-slate-300 bg-slate-50 text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.group_name}{" "}
                  {g.status === "active"
                    ? "（開放評分中）"
                    : g.status === "draft"
                      ? "（準備中）"
                      : "（已結算）"}
                </option>
              ))}
            </select>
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

        {/* Draft / Preparing Waiting Banner */}
        {selectedGroup && selectedGroup.status === "draft" && (
          <section
            role="status"
            className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-6 text-center space-y-3 shadow-xs"
          >
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 mx-auto">
              <Clock className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-amber-950">
              {selectedGroup.group_name} — 準備中
            </h2>
            <p className="text-sm sm:text-base font-semibold text-amber-900">
              此組別目前處於『準備中』狀態，尚未開放評分，請等候管理員通知。
            </p>
            <div>
              <button
                type="button"
                onClick={() => void loadGroups(judgeCode)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-bold transition cursor-pointer"
              >
                <RefreshCw
                  className={`w-4 h-4 ${loadingGroups ? "animate-spin" : ""}`}
                />
                重新檢查開放狀態
              </button>
            </div>
          </section>
        )}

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
