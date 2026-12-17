"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  ListOrdered,
  LogOut,
  Moon,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Sun,
  Trophy,
  AlertTriangle,
  X,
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
import { Skeleton } from "@/components/ui/Skeleton";
import { Alert } from "@/components/ui/Alert";

const JUDGE_CODE_STORAGE_KEY = "gradingsys_judge_code_v1";
const JUDGE_THEME_STORAGE_KEY = "gradingsys_judge_theme_v1";

type FilterMode = "all" | "pending" | "locked";

function useIsLandscapeSplit(): boolean {
  const [isSplit, setIsSplit] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsSplit(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return isSplit;
}

export function JudgeWorkspace() {
  const searchParams = useSearchParams();
  const isLandscapeSplit = useIsLandscapeSplit();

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
  const [searchQuery, setSearchQuery] = useState("");
  const [criteriaDescOpen, setCriteriaDescOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);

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
    const savedTheme = window.localStorage.getItem(JUDGE_THEME_STORAGE_KEY);
    if (savedTheme === "dark") {
      setDarkMode(true);
    }
    setHydrated(true);
  }, [queryJudge, queryWebhook]);

  const toggleTheme = () => {
    setDarkMode((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(
          JUDGE_THEME_STORAGE_KEY,
          next ? "dark" : "light"
        );
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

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
            err instanceof Error
              ? err.message
              : "無法載入比賽組別，請稍後再試。"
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
    setSearchQuery("");
    setCriteriaDescOpen(false);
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

  // Compute progress, search & filtered list
  const participants = bundle?.participants ?? [];
  const submissionsMap = bundle?.submissionsByParticipant ?? {};

  const scoredCount = useMemo(
    () => participants.filter((p) => Boolean(submissionsMap[p.id])).length,
    [participants, submissionsMap]
  );

  const firstPendingParticipant = useMemo(
    () => participants.find((p) => !submissionsMap[p.id]) ?? null,
    [participants, submissionsMap]
  );

  const filteredParticipants = useMemo(() => {
    let list = participants;
    if (filterMode === "locked") {
      list = list.filter((p) => Boolean(submissionsMap[p.id]));
    } else if (filterMode === "pending") {
      list = list.filter((p) => !submissionsMap[p.id]);
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) =>
        p.participant_code.toLowerCase().includes(q) ||
        p.name_or_class.toLowerCase().includes(q) ||
        p.performance_item.toLowerCase().includes(q)
    );
  }, [participants, submissionsMap, filterMode, searchQuery]);

  const selectedParticipant = useMemo(
    () => participants.find((p) => p.id === selectedParticipantId) ?? null,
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

  const renderTopBar = (maxWidthClass: string, onRefreshClick: () => void) => (
    <header className="sticky top-0 z-30 shrink-0 bg-[var(--judge-accent)] text-[var(--judge-on-accent)] shadow-sm">
      <div
        className={`${maxWidthClass} mx-auto pt-[calc(0.625rem+env(safe-area-inset-top))] pb-2.5 pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))] sm:px-6 sm:py-3 flex items-center justify-between gap-2.5`}
      >
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-80 flex items-center gap-1">
            <Star className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
            <span className="truncate">才藝比賽評審端</span>
          </div>
          <div className="text-base sm:text-lg font-extrabold flex items-center gap-2 truncate">
            <span className="truncate font-mono">{judgeCode}</span>
            {!supabaseReady && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/10 text-[11px] font-bold shrink-0">
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                Demo
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={darkMode ? "切換為亮色主題" : "切換為深色主題"}
            title={darkMode ? "切換為亮色主題" : "切換為深色主題"}
            className="w-11 h-11 rounded-xl bg-black/10 hover:bg-black/15 active:bg-black/20 flex items-center justify-center transition-colors"
          >
            {darkMode ? (
              <Sun className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onRefreshClick}
            aria-label="重新整理"
            title="重新整理"
            className="w-11 h-11 rounded-xl bg-black/10 hover:bg-black/15 active:bg-black/20 flex items-center justify-center transition-colors"
          >
            <RefreshCw
              className={`w-4 h-4 ${
                loadingGroups || loadingBundle ? "animate-spin" : ""
              }`}
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            onClick={handleSwitchJudge}
            aria-label="切換評審"
            title="切換評審"
            className="inline-flex items-center justify-center gap-1.5 min-w-[44px] h-11 px-3 sm:px-3.5 rounded-xl bg-[#101013] hover:bg-[#1E1E24] active:bg-[#2A2A32] text-xs font-bold text-white transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">切換評審</span>
          </button>
        </div>
      </div>
    </header>
  );

  if (!hydrated) {
    return (
      <div className="min-h-dvh bg-[var(--surface-canvas)]">
        <div className="h-16 bg-[var(--judge-accent)]" />
        <div className="max-w-3xl mx-auto px-4 py-6 space-y-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      </div>
    );
  }

  if (!judgeCode) {
    return <JudgeEntryGate onEnter={handleEnterJudge} />;
  }

  if (!groupsInitialized && loadingGroups) {
    return (
      <div
        className={`min-h-dvh bg-[var(--surface-canvas)] ${
          darkMode ? "judge-dark" : ""
        }`}
      >
        <div className="h-16 bg-[var(--judge-accent)]" />
        <div className="max-w-3xl mx-auto px-4 py-6 space-y-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // 狀況 A：目前沒有任何組別開放評分 (openGroups.length === 0)
  // --------------------------------------------------------------------------
  if (openGroups.length === 0) {
    const allGroupsSettled =
      orderedGroups.length > 0 &&
      orderedGroups.every((g) => g.status === "settled");

    return (
      <div
        className={`min-h-dvh flex flex-col transition-colors bg-[var(--surface-canvas)] text-[var(--ink-primary)] ${
          darkMode ? "judge-dark" : ""
        }`}
      >
        {renderTopBar("max-w-3xl", () => void loadGroups(judgeCode))}

        <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 pt-6 pb-[calc(2rem+env(safe-area-inset-bottom))] flex flex-col justify-center space-y-6">
          {errorMsg && (
            <Alert variant="danger" title="連線提醒">
              {errorMsg}
            </Alert>
          )}

          {allGroupsSettled ? (
            <section
              role="status"
              data-testid="judge-completion-screen"
              className="rounded-3xl bg-[var(--surface-elevated)] border border-emerald-500/40 p-6 sm:p-8 text-center space-y-5 shadow-lg"
            >
              <div className="relative inline-flex items-center justify-center w-20 h-20 rounded-3xl bg-emerald-500/15 border border-emerald-500/35 mx-auto">
                <Trophy
                  className={`w-10 h-10 ${
                    darkMode ? "text-amber-300" : "text-amber-600"
                  }`}
                  aria-hidden="true"
                />
                <span className="absolute -bottom-1.5 -right-1.5 inline-flex items-center justify-center w-7 h-7 rounded-full bg-emerald-600 text-white shadow">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                </span>
              </div>

              <div className="space-y-3">
                <div
                  className={`inline-flex items-center gap-2 px-3.5 py-1 rounded-full border text-xs font-bold ${
                    darkMode
                      ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-200"
                      : "bg-emerald-50 border-emerald-200 text-emerald-800"
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>賽事圓滿落幕 · 全數組別已結算</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--ink-primary)]">
                  所有組別評分已全數完結
                </h1>
                <p className="text-sm sm:text-base text-[var(--ink-secondary)] leading-relaxed max-w-lg mx-auto">
                  感謝{" "}
                  <span className="font-mono font-bold text-[var(--brand-accent-ink)]">
                    {judgeCode}
                  </span>{" "}
                  老師的專業評審與辛勞付出，所有評分數據已安全同步並完成結算，您現在可以安心關閉此頁面。
                </p>
              </div>

              <div className="pt-1 flex flex-wrap items-center justify-center gap-2 text-xs text-[var(--ink-muted)]">
                <Radio className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                <span>即時同步待機中（若管理員解除結算將自動切換）</span>
              </div>
            </section>
          ) : (
            <section
              role="status"
              data-testid="judge-waiting-screen"
              className="rounded-3xl bg-[var(--surface-elevated)] border border-[var(--border-default)] p-6 sm:p-8 text-center space-y-5 shadow-lg"
            >
              <div className="relative inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-[var(--judge-accent-soft)] border border-amber-400/40 mx-auto">
                <Clock
                  className="w-8 h-8 text-[var(--brand-accent-ink)] animate-pulse"
                  aria-hidden="true"
                />
              </div>

              <div className="space-y-2.5">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[var(--surface-subtle)] border border-[var(--border-default)] text-[var(--ink-secondary)] text-xs font-bold">
                  <Radio
                    className="w-3.5 h-3.5 text-emerald-600 animate-pulse"
                    aria-hidden="true"
                  />
                  <span>目前評審：{judgeCode} · 即時連線等待中</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--ink-primary)]">
                  等待開放評分
                </h1>
                <p className="text-sm sm:text-base text-[var(--ink-secondary)] leading-relaxed max-w-md mx-auto">
                  比賽尚未開始或下一組準備中，系統將於管理員開放評分後自動進入
                </p>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => void loadGroups(judgeCode)}
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--judge-accent)] hover:bg-[var(--judge-accent-hover)] text-[var(--judge-on-accent)] text-sm font-bold transition-colors shadow-xs"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${loadingGroups ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  立即檢查開放狀態
                </button>
              </div>
            </section>
          )}

          {/* Schedule Progress / Completion Overview List (2 cols on iPad) */}
          <section className="rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-default)] p-5 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--ink-primary)]">
                <ListOrdered
                  className="w-4 h-4 text-[var(--brand-accent-ink)]"
                  aria-hidden="true"
                />
                <span>
                  {allGroupsSettled ? "賽程完結總覽" : "各組賽程順序與狀態"}
                </span>
              </div>
              <span className="text-xs font-medium text-[var(--ink-muted)]">
                共 {orderedGroups.length} 組
              </span>
            </div>

            {orderedGroups.length === 0 ? (
              <div className="p-4 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-default)] text-center text-xs text-[var(--ink-muted)]">
                管理員尚未建立比賽組別，請稍候。
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {orderedGroups.map((g, idx) => (
                  <div
                    key={g.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-default)]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[var(--surface-muted)] text-[var(--brand-accent-ink)] font-mono text-xs font-bold shrink-0">
                        第 {idx + 1} 組
                      </span>
                      <span className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                        {g.group_name}
                      </span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold shrink-0 border ${
                        g.status === "settled"
                          ? darkMode
                            ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                            : "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : darkMode
                            ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {g.status === "settled" ? (
                        <>
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                          已結算
                        </>
                      ) : (
                        <>
                          <Clock className="w-3 h-3" aria-hidden="true" />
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

  // On Phone & iPad Portrait (< 1024px): Full-screen ScoringForm when a participant is selected
  if (!isLandscapeSplit && selectedParticipant && bundle && selectedGroup) {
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
        darkMode={darkMode}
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
  const hasCriteriaDescriptions = Boolean(
    bundle?.criteria.some((c) => Boolean(c.description?.trim()))
  );

  // Reusable Group Switcher & Criteria Header Block
  const renderGroupCard = (compactForSidebar = false) => (
    <section className="rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-default)] p-4 space-y-3 shadow-2xs">
      {isSingleOpenLocked && selectedGroup ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[var(--judge-accent)] text-[var(--judge-on-accent)] font-mono text-xs font-extrabold shrink-0">
              第 {groupOrderMap.get(selectedGroup.id) ?? 1} 組
            </span>
            <h2 className="text-base sm:text-lg font-extrabold text-[var(--ink-primary)] truncate">
              {selectedGroup.group_name}
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 text-xs font-bold shrink-0">
            <Radio
              className="w-3 h-3 text-emerald-600 animate-pulse"
              aria-hidden="true"
            />
            開放評分
          </span>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs sm:text-sm font-bold text-[var(--ink-secondary)]">
              開放組別（{openGroups.length} 組）
            </span>
            {selectedGroup && (
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-xs font-bold shrink-0">
                開放評分中
              </span>
            )}
          </div>

          <div
            className="flex flex-nowrap overflow-x-auto snap-x no-scrollbar gap-2 pb-1"
            role="tablist"
            aria-label="開放組別切換"
          >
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
                  className={`snap-start shrink-0 inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-full text-xs sm:text-sm font-bold transition-colors border ${
                    isCurrent
                      ? "bg-[var(--judge-accent)] border-[var(--judge-accent)] text-[var(--judge-on-accent)] shadow-xs"
                      : "bg-[var(--surface-subtle)] border-[var(--border-default)] text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]"
                  }`}
                >
                  <span
                    className={`px-1.5 py-0.5 rounded text-xs font-mono ${
                      isCurrent
                        ? "bg-black/15 text-[var(--judge-on-accent)]"
                        : "bg-[var(--surface-muted)] text-[var(--ink-secondary)]"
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

      {!compactForSidebar && bundle && bundle.criteria.length > 0 && (
        <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--ink-muted)]">
              本組統一評分標準（全組一致）：
            </span>
            {hasCriteriaDescriptions && (
              <button
                type="button"
                onClick={() => setCriteriaDescOpen((prev) => !prev)}
                aria-expanded={criteriaDescOpen}
                className="inline-flex items-center gap-1 min-h-[32px] px-2.5 py-1 rounded-lg bg-[var(--surface-subtle)] hover:bg-[var(--surface-muted)] border border-[var(--border-default)] text-xs font-semibold text-[var(--ink-secondary)] transition-colors shrink-0"
              >
                <span>{criteriaDescOpen ? "收合細則" : "評分細則"}</span>
                {criteriaDescOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {bundle.criteria.map((c) => (
              <span
                key={c.id}
                className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${
                  darkMode
                    ? "bg-amber-500/15 text-amber-200 border-amber-400/30"
                    : "bg-amber-50 text-amber-900 border-amber-200"
                }`}
              >
                {c.name} {Number(c.weight)}%
              </span>
            ))}
          </div>

          {hasCriteriaDescriptions && criteriaDescOpen && (
            <div className="rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-default)] p-3 space-y-1.5">
              {bundle.criteria
                .filter((c) => Boolean(c.description?.trim()))
                .map((c) => (
                  <div
                    key={`desc-${c.id}`}
                    className="text-xs leading-relaxed whitespace-pre-line break-words text-[var(--ink-secondary)]"
                  >
                    <span className="font-bold text-[var(--ink-primary)]">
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
  );

  // Reusable Progress, Filter Tabs & Optional Search Input
  const renderProgressAndFilterCard = () =>
    bundle ? (
      <section className="rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-default)] p-4 space-y-3 shadow-2xs">
        <div
          className="flex items-center justify-between gap-2"
          aria-live="polite"
        >
          <div className="flex items-center gap-1.5">
            <Star
              className="w-4 h-4 text-[var(--judge-accent)] fill-current shrink-0"
              aria-hidden="true"
            />
            <span className="text-sm font-bold text-[var(--ink-primary)]">
              評分進度
            </span>
          </div>
          <span className="text-xs sm:text-sm font-extrabold tabular-nums text-[var(--brand-accent-ink)]">
            {scoredCount} / {totalCount} 位（{progressPct}%）
          </span>
        </div>

        <div className="w-full h-2.5 rounded-full bg-[var(--surface-muted)] overflow-hidden">
          <div
            className="h-full bg-[var(--judge-accent)] rounded-full transition-[width] duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="flex gap-2" role="tablist" aria-label="參賽者篩選">
          {(
            [
              { id: "all", label: `全部 (${totalCount})` },
              { id: "pending", label: `待評 (${totalCount - scoredCount})` },
              { id: "locked", label: `已評 (${scoredCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filterMode === tab.id}
              onClick={() => setFilterMode(tab.id)}
              className={`flex-1 min-h-[44px] py-2 px-2.5 rounded-full text-xs sm:text-sm font-bold transition-colors border ${
                filterMode === tab.id
                  ? darkMode
                    ? "bg-amber-500/20 border-amber-400 text-amber-200"
                    : "bg-amber-100 border-[var(--judge-accent)] text-amber-950"
                  : "bg-[var(--surface-subtle)] border-[var(--border-default)] text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {participants.length > 6 && (
          <div className="relative">
            <Search
              className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜尋編號、姓名或表演項目"
              aria-label="搜尋參賽者"
              className="w-full min-h-[44px] pl-10 pr-10 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-default)] text-base sm:text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--judge-accent)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="清除搜尋"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </section>
    ) : null;

  // Reusable Participant List Cards
  const renderParticipantCards = (gridColsClass: string) =>
    bundle ? (
      <section className={gridColsClass} aria-label="參賽者名單">
        {filteredParticipants.length === 0 ? (
          <div className="col-span-full rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-default)] p-8 text-center text-sm text-[var(--ink-muted)]">
            此篩選條件下沒有參賽者。
          </div>
        ) : (
          filteredParticipants.map((participant) => {
            const locked = submissionsMap[participant.id] ?? null;
            const isSelected =
              isLandscapeSplit && selectedParticipantId === participant.id;

            return (
              <button
                key={participant.id}
                type="button"
                onClick={() => {
                  setSelectedParticipantId(participant.id);
                  if (!isLandscapeSplit) {
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }
                }}
                aria-current={isSelected ? "true" : undefined}
                className={`w-full text-left rounded-2xl border p-4 transition-colors flex items-center justify-between gap-3 shadow-2xs active:scale-[0.99] ${
                  isSelected
                    ? "bg-[var(--judge-accent-soft)] border-[var(--judge-accent)] ring-2 ring-[var(--judge-accent)]"
                    : locked
                      ? darkMode
                        ? "bg-emerald-950/35 border-emerald-700/50 hover:border-emerald-500"
                        : "bg-emerald-50/70 border-emerald-200 hover:border-emerald-300"
                      : "bg-[var(--surface-elevated)] border-[var(--border-default)] hover:border-[var(--judge-accent)]"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-1.5">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-md font-mono text-xs font-extrabold ${
                        darkMode
                          ? "bg-[var(--judge-accent)] text-[var(--judge-on-accent)]"
                          : "bg-[#101013] text-white"
                      }`}
                    >
                      {participant.participant_code}
                    </span>
                    {locked ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-xs font-bold">
                        <CheckCircle2
                          className="w-3 h-3 text-emerald-700"
                          aria-hidden="true"
                        />
                        已評分 (Locked)
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          darkMode
                            ? "bg-amber-500/20 text-amber-200"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        待評分
                      </span>
                    )}
                  </div>

                  <div className="text-base font-bold truncate text-[var(--ink-primary)]">
                    {participant.name_or_class}
                  </div>
                  <div className="text-sm line-clamp-2 sm:truncate mt-0.5 text-[var(--ink-muted)]">
                    {participant.performance_item}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {locked ? (
                    <div className="text-right">
                      <div className="text-xs font-bold text-emerald-600 flex items-center justify-end gap-1">
                        <Star
                          className="w-3.5 h-3.5 text-[var(--judge-accent)] fill-current"
                          aria-hidden="true"
                        />
                        總分
                      </div>
                      <div
                        className={`text-lg font-extrabold tabular-nums ${
                          darkMode ? "text-emerald-300" : "text-emerald-800"
                        }`}
                      >
                        {locked.weightedTotal.toFixed(2)}
                      </div>
                    </div>
                  ) : (
                    <span className="px-3.5 py-2 rounded-full bg-[var(--judge-accent)] text-[var(--judge-on-accent)] text-xs font-extrabold">
                      評分
                    </span>
                  )}
                  <ChevronRight
                    className="w-4 h-4 text-[var(--ink-muted)]"
                    aria-hidden="true"
                  />
                </div>
              </button>
            );
          })
        )}
      </section>
    ) : null;

  const handleRefreshAll = () => {
    void loadGroups(judgeCode);
    if (selectedGroup) {
      void loadBundle(selectedGroup, judgeCode);
    }
  };

  // --------------------------------------------------------------------------
  // iPad Landscape Split View (>= 1024px): Master-Detail Layout
  // --------------------------------------------------------------------------
  if (isLandscapeSplit) {
    return (
      <div
        className={`h-dvh flex flex-col overflow-hidden transition-colors bg-[var(--surface-canvas)] text-[var(--ink-primary)] ${
          darkMode ? "judge-dark" : ""
        }`}
      >
        {renderTopBar("max-w-none", handleRefreshAll)}

        <div className="flex-1 min-h-0 grid grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[380px_minmax(0,1fr)] overflow-hidden">
          {/* Left Master Pane: Group Switcher + Progress/Filter + Participant List */}
          <aside className="h-full overflow-y-auto overscroll-contain border-r border-[var(--border-default)] bg-[var(--surface-subtle)]/50 p-4 space-y-4">
            {errorMsg && (
              <Alert variant="danger" title="資料載入提醒">
                {errorMsg}
              </Alert>
            )}
            {renderGroupCard(true)}
            {renderProgressAndFilterCard()}
            {renderParticipantCards("grid grid-cols-1 gap-2.5 pb-6")}
          </aside>

          {/* Right Detail Pane: Embedded ScoringForm OR Group Overview */}
          <main className="h-full min-h-0 overflow-hidden">
            {selectedParticipant && bundle && selectedGroup ? (
              <ScoringForm
                key={selectedParticipant.id}
                group={bundle.group}
                criteria={bundle.criteria}
                participant={selectedParticipant}
                judgeCode={judgeCode}
                webhookUrl={resolveWebhookUrl(queryWebhook)}
                lockedSubmission={
                  submissionsMap[selectedParticipant.id] ?? null
                }
                hasNextPending={Boolean(nextPendingParticipant)}
                darkMode={darkMode}
                embedded
                onBack={() => setSelectedParticipantId(null)}
                onLocked={handleLockedSubmission}
                onNextPending={() => {
                  if (nextPendingParticipant) {
                    setSelectedParticipantId(nextPendingParticipant.id);
                  }
                }}
              />
            ) : (
              <div className="h-full overflow-y-auto overscroll-contain p-8 flex items-center justify-center">
                <div className="w-full max-w-2xl rounded-3xl bg-[var(--surface-elevated)] border border-[var(--border-default)] p-8 space-y-6 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                        iPad 雙欄評分工作區
                      </div>
                      <h2 className="text-2xl font-extrabold text-[var(--ink-primary)] mt-1">
                        {selectedGroup?.group_name ?? "請選擇比賽組別"}
                      </h2>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 text-xs font-bold">
                      <Radio
                        className="w-3 h-3 text-emerald-600 animate-pulse"
                        aria-hidden="true"
                      />
                      開放評分中
                    </span>
                  </div>

                  {bundle && bundle.criteria.length > 0 && (
                    <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
                      <div className="text-sm font-bold text-[var(--ink-primary)]">
                        本組統一評分標準與細則
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {bundle.criteria.map((c, idx) => (
                          <div
                            key={c.id}
                            className="rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-default)] p-3.5 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-bold text-[var(--ink-primary)]">
                                {idx + 1}. {c.name}
                              </span>
                              <span className="font-mono text-xs font-extrabold text-[var(--brand-accent-ink)]">
                                {Number(c.weight)}%
                              </span>
                            </div>
                            {c.description?.trim() && (
                              <p className="text-xs text-[var(--ink-secondary)] whitespace-pre-line leading-relaxed">
                                {c.description.trim()}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)]">
                    <div className="text-sm text-[var(--ink-secondary)]">
                      請從左側名單點選參賽者開始評分（已完成{" "}
                      <strong className="font-mono text-[var(--ink-primary)]">
                        {scoredCount} / {totalCount}
                      </strong>{" "}
                      位）
                    </div>
                    {firstPendingParticipant && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedParticipantId(firstPendingParticipant.id)
                        }
                        className="inline-flex items-center gap-2 min-h-[48px] px-5 py-2.5 rounded-xl bg-[var(--judge-accent)] hover:bg-[var(--judge-accent-hover)] text-[var(--judge-on-accent)] text-sm font-bold shadow-xs transition-colors"
                      >
                        <span>
                          開始評分：{firstPendingParticipant.participant_code}
                        </span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // Phone & iPad Portrait Layout (< 1024px)
  // --------------------------------------------------------------------------
  return (
    <div
      className={`min-h-dvh pb-[calc(3rem+env(safe-area-inset-bottom))] transition-colors bg-[var(--surface-canvas)] text-[var(--ink-primary)] ${
        darkMode ? "judge-dark" : ""
      }`}
    >
      {renderTopBar("max-w-4xl", handleRefreshAll)}

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        {errorMsg && (
          <Alert variant="danger" title="資料載入提醒">
            {errorMsg}
          </Alert>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          {renderGroupCard(false)}
          {renderProgressAndFilterCard()}
        </div>

        {firstPendingParticipant && (
          <button
            type="button"
            onClick={() => {
              setSelectedParticipantId(firstPendingParticipant.id);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[var(--judge-accent)] hover:bg-[var(--judge-accent-hover)] text-[var(--judge-on-accent)] font-bold text-sm sm:text-base flex items-center justify-between gap-3 shadow-xs transition-colors"
          >
            <span className="truncate">
              評分下一位待評：{firstPendingParticipant.participant_code} －{" "}
              {firstPendingParticipant.name_or_class}
            </span>
            <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>
        )}

        {renderParticipantCards("grid grid-cols-1 md:grid-cols-2 gap-3")}
      </main>
    </div>
  );
}
