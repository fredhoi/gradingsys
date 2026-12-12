"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertCircle,
  Award,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Plus,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import type {
  AdminBonusItem,
  CompetitionGroupRow,
  SettlementResultRow,
} from "@/types/database";
import type { CriterionConfig } from "@/lib/scoringEngine";
import {
  addSpecialAward,
  clearAdminSession,
  createGroupFromCsv,
  deleteCompetitionGroup,
  deleteParticipant,
  dispatchGlobalJudges,
  fetchAllGroups,
  fetchGlobalJudgeCount,
  fetchGroupBundle,
  fetchGroupRecordSummaries,
  fetchSavedClassSizesByName,
  fetchWebhookUrlSetting,
  loadAdminSession,
  persistSettlementResults,
  previewGlobalJudgeReduction,
  removeSpecialAward,
  renameCompetitionGroup,
  reorderCompetitionGroups,
  resetGroupScores,
  resetJudgeProgress,
  saveGroupCriteria,
  saveWebhookUrlSetting,
  simulateDemoJudgeSubmission,
  subscribeToGroupRealtime,
  unlockGroupSettlement,
  updateGroupBonusPresets,
  updateGroupClassParticipationConfig,
  updateGroupStatus,
  updateParticipantBonuses,
  updateParticipantClassParticipation,
  updateParticipantOvertime,
  type AdminSession,
  type CsvParticipantInput,
  type GroupBundle,
  type GroupRecordSummary,
  type RealtimeStatus,
} from "./supabaseAdminClient";
import { AdminLoginGate } from "./AdminLoginGate";
import { GroupSwitcherBar } from "./GroupSwitcherBar";
import { GroupRecordsPanel } from "./GroupRecordsPanel";
import { CsvImportModal } from "./CsvImportModal";
import { CriteriaConfigPanel } from "./CriteriaConfigPanel";
import { JudgeDispatchPanel } from "./JudgeDispatchPanel";
import { ParticipantBonusPanel } from "./ParticipantBonusPanel";
import { MonitoringAndSettlePanel } from "./MonitoringAndSettlePanel";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";

export function AdminDashboard() {
  const [session, setSession] = useState<AdminSession | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const [groups, setGroups] = useState<CompetitionGroupRow[]>([]);
  const [groupSummaries, setGroupSummaries] = useState<GroupRecordSummary[]>([]);
  const [globalJudgeCount, setGlobalJudgeCount] = useState<number>(3);
  const [savedClassSizesByName, setSavedClassSizesByName] = useState<
    Record<string, number>
  >({});
  const [loadingSummaries, setLoadingSummaries] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [bundle, setBundle] = useState<GroupBundle | null>(null);
  const [loadingBundle, setLoadingBundle] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const [realtimeStatus, setRealtimeStatus] =
    useState<RealtimeStatus>("disconnected");
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"monitoring" | "bonuses" | "setup">(
    "monitoring"
  );
  const lastAutoTabGroupRef = React.useRef<string | null>(null);

  useEffect(() => {
    setSession(loadAdminSession());
    setHydrated(true);
  }, []);

  const loadGroupSummaries = useCallback(async (activeSession: AdminSession) => {
    setLoadingSummaries(true);
    try {
      const summaries = await fetchGroupRecordSummaries(activeSession);
      setGroupSummaries(summaries);
    } catch {
      // Non-blocking: groups list error is handled by loadGroupsAndSelect
    } finally {
      setLoadingSummaries(false);
    }
  }, []);

  const loadGroupsAndSelect = useCallback(
    async (activeSession: AdminSession, preferredGroupId?: string) => {
      setGlobalError(null);
      try {
        const [list, summaries, judgeCount, classSizes] = await Promise.all([
          fetchAllGroups(activeSession),
          fetchGroupRecordSummaries(activeSession).catch(() => null),
          fetchGlobalJudgeCount(activeSession).catch(() => null),
          fetchSavedClassSizesByName(activeSession).catch(() => null),
        ]);
        setGroups(list);
        if (summaries) {
          setGroupSummaries(summaries);
        }
        if (typeof judgeCount === "number") {
          setGlobalJudgeCount(judgeCount);
        }
        if (classSizes) {
          setSavedClassSizesByName(classSizes);
        }
        setSelectedGroupId((prev) => {
          if (preferredGroupId && list.some((g) => g.id === preferredGroupId)) {
            return preferredGroupId;
          }
          if (prev && list.some((g) => g.id === prev)) {
            return prev;
          }
          const active = list.find((g) => g.status === "active");
          return active?.id ?? list[0]?.id ?? null;
        });
      } catch (err) {
        setGlobalError(err instanceof Error ? err.message : "載入組別列表失敗。");
      }
    },
    []
  );

  const loadBundle = useCallback(
    async (activeSession: AdminSession, groupId: string) => {
      setLoadingBundle(true);
      setGlobalError(null);
      try {
        const data = await fetchGroupBundle(activeSession, groupId);
        setBundle(data);
      } catch (err) {
        setGlobalError(err instanceof Error ? err.message : "載入組別資料失敗。");
      } finally {
        setLoadingBundle(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!session) return;
    void loadGroupsAndSelect(session);
  }, [session, loadGroupsAndSelect]);

  useEffect(() => {
    if (!session || !selectedGroupId) {
      setBundle(null);
      return;
    }

    void loadBundle(session, selectedGroupId);

    const unsubscribe = subscribeToGroupRealtime(
      session,
      selectedGroupId,
      () => {
        void loadBundle(session, selectedGroupId);
        void fetchAllGroups(session).then(setGroups).catch(() => {});
        void fetchGlobalJudgeCount(session)
          .then(setGlobalJudgeCount)
          .catch(() => {});
        void loadGroupSummaries(session);
      },
      setRealtimeStatus
    );

    return () => {
      unsubscribe();
    };
  }, [session, selectedGroupId, loadBundle, loadGroupSummaries]);

  const handleLogout = () => {
    clearAdminSession();
    setSession(null);
    setGroups([]);
    setGroupSummaries([]);
    setSelectedGroupId(null);
    setBundle(null);
  };

  const handleCreateGroup = async (
    groupName: string,
    participants: CsvParticipantInput[]
  ) => {
    if (!session) return;
    const created = await createGroupFromCsv(session, groupName, participants);
    await loadGroupsAndSelect(session, created.id);
    await loadBundle(session, created.id);
  };

  const handleActivateGroup = async (targetGroupId?: string) => {
    const groupId = targetGroupId ?? selectedGroupId;
    if (!session || !groupId) return;
    setStatusUpdating(true);
    setGlobalError(null);
    try {
      await updateGroupStatus(session, groupId, "active");
      await loadGroupsAndSelect(session, selectedGroupId ?? groupId);
      if (groupId === selectedGroupId) {
        await loadBundle(session, groupId);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "無法開放組別評分。";
      if (targetGroupId) {
        throw new Error(msg);
      }
      setGlobalError(msg);
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleRevertToDraft = async (targetGroupId?: string) => {
    const groupId = targetGroupId ?? selectedGroupId;
    if (!session || !groupId) return;
    setStatusUpdating(true);
    setGlobalError(null);
    try {
      await updateGroupStatus(session, groupId, "draft");
      await loadGroupsAndSelect(session, selectedGroupId ?? groupId);
      if (groupId === selectedGroupId) {
        await loadBundle(session, groupId);
      }
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleSaveCriteria = async (criteria: CriterionConfig[]) => {
    if (!session || !selectedGroupId) return;
    await saveGroupCriteria(session, selectedGroupId, criteria);
    await loadBundle(session, selectedGroupId);
  };

  const handleAddSpecialAward = async (
    awardName: string,
    criterionId: string
  ) => {
    if (!session || !selectedGroupId) return;
    await addSpecialAward(session, selectedGroupId, awardName, criterionId);
    await loadBundle(session, selectedGroupId);
  };

  const handleRemoveSpecialAward = async (awardId: string) => {
    if (!session || !selectedGroupId) return;
    await removeSpecialAward(session, selectedGroupId, awardId);
    await loadBundle(session, selectedGroupId);
  };

  const handleDispatchGlobalJudges = async (
    count: number,
    confirmDeleteScored = false
  ) => {
    if (!session) return;
    const savedCount = await dispatchGlobalJudges(
      session,
      count,
      confirmDeleteScored
    );
    setGlobalJudgeCount(savedCount);
    await Promise.all([
      loadGroupsAndSelect(session, selectedGroupId ?? undefined),
      selectedGroupId ? loadBundle(session, selectedGroupId) : Promise.resolve(),
    ]);
  };

  const handleUpdateBonusPresets = async (presets: string[]) => {
    if (!session || !selectedGroupId) return;
    await updateGroupBonusPresets(session, selectedGroupId, presets);
    await loadBundle(session, selectedGroupId);
  };

  const handlePersistSettlement = async (
    rows: Omit<SettlementResultRow, "id" | "settled_at">[]
  ) => {
    if (!session || !selectedGroupId) return;
    await persistSettlementResults(session, selectedGroupId, rows);
    await loadGroupsAndSelect(session, selectedGroupId);
    await loadBundle(session, selectedGroupId);
  };

  const handleSimulateScore = async (
    judgeId: string,
    participantId: string
  ) => {
    if (!session || !selectedGroupId) return;
    await simulateDemoJudgeSubmission(selectedGroupId, judgeId, participantId);
    await Promise.all([
      loadBundle(session, selectedGroupId),
      loadGroupSummaries(session),
    ]);
  };

  const handleDeleteGroup = async (groupId: string) => {
    if (!session) return;
    await deleteCompetitionGroup(session, groupId);
    const nextList = await fetchAllGroups(session);
    setGroups(nextList);
    await loadGroupSummaries(session);

    if (groupId === selectedGroupId) {
      const nextGroup =
        nextList.find((g) => g.status === "active") ?? nextList[0] ?? null;
      setSelectedGroupId(nextGroup?.id ?? null);
      if (!nextGroup) {
        setBundle(null);
      }
    }
  };

  const handleResetGroupScores = async (groupId: string) => {
    if (!session) return;
    await resetGroupScores(session, groupId);
    await loadGroupsAndSelect(session, selectedGroupId ?? groupId);
    if (groupId === selectedGroupId) {
      await loadBundle(session, groupId);
    }
  };

  const handleRenameGroup = async (groupId: string, newName: string) => {
    if (!session) return;
    await renameCompetitionGroup(session, groupId, newName);
    await loadGroupsAndSelect(session, selectedGroupId ?? groupId);
    if (groupId === selectedGroupId) {
      await loadBundle(session, groupId);
    }
  };

  const handleUnlockSettlement = async (groupId: string) => {
    if (!session) return;
    await unlockGroupSettlement(session, groupId);
    await loadGroupsAndSelect(session, selectedGroupId ?? groupId);
    if (groupId === selectedGroupId) {
      await loadBundle(session, groupId);
    }
  };

  const handleReorderGroups = async (orderedGroupIds: string[]) => {
    if (!session) return;

    const prevGroups = groups;
    const prevSummaries = groupSummaries;
    const orderById = new Map(orderedGroupIds.map((id, idx) => [id, idx + 1]));

    const optimisticGroups = [...prevGroups]
      .map((g) => ({
        ...g,
        sort_order: orderById.get(g.id) ?? Number(g.sort_order ?? 0),
      }))
      .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0));

    const optimisticSummaries = [...prevSummaries]
      .map((s) => ({
        ...s,
        group: {
          ...s.group,
          sort_order: orderById.get(s.group.id) ?? Number(s.group.sort_order ?? 0),
        },
      }))
      .sort(
        (a, b) =>
          Number(a.group.sort_order ?? 0) - Number(b.group.sort_order ?? 0)
      );

    setGroups(optimisticGroups);
    setGroupSummaries(optimisticSummaries);

    try {
      const reordered = await reorderCompetitionGroups(session, orderedGroupIds);
      setGroups(reordered);
      await loadGroupSummaries(session);
    } catch (err) {
      setGroups(prevGroups);
      setGroupSummaries(prevSummaries);
      throw err;
    }
  };

  const handleDeleteParticipant = async (participantId: string) => {
    if (!session || !selectedGroupId) return;
    await deleteParticipant(session, selectedGroupId, participantId);
    await Promise.all([
      loadBundle(session, selectedGroupId),
      loadGroupSummaries(session),
    ]);
  };

  const handleResetJudgeProgress = async (judgeId: string) => {
    if (!session || !selectedGroupId) return;
    await resetJudgeProgress(session, selectedGroupId, judgeId);
    await Promise.all([
      loadBundle(session, selectedGroupId),
      loadGroupSummaries(session),
    ]);
  };

  const handleUpdateParticipantBonuses = async (
    participantId: string,
    bonuses: AdminBonusItem[]
  ) => {
    if (!session || !selectedGroupId) return;
    await updateParticipantBonuses(session, selectedGroupId, participantId, bonuses);
    await loadBundle(session, selectedGroupId);
  };

  const handleUpdateClassParticipationConfig = async (config: {
    enable_class_participation: boolean;
    class_participation_max_points: number;
  }) => {
    if (!session || !selectedGroupId) return;
    const updatedGroup = await updateGroupClassParticipationConfig(
      session,
      selectedGroupId,
      config
    );
    setGroups((prev) =>
      prev.map((g) => (g.id === updatedGroup.id ? updatedGroup : g))
    );
    await loadBundle(session, selectedGroupId);
  };

  const handleSaveParticipantClassSize = async (
    participantId: string,
    totalClassSize: number
  ) => {
    if (!session || !selectedGroupId) return;
    const updated = await updateParticipantClassParticipation(
      session,
      selectedGroupId,
      participantId,
      { total_class_size: totalClassSize }
    );
    setSavedClassSizesByName((prev) => ({
      ...prev,
      [updated.name_or_class.trim()]: totalClassSize,
    }));
    await loadBundle(session, selectedGroupId);
  };

  const handleApplyClassParticipationBonus = async (
    participantId: string,
    params: {
      totalClassSize: number;
      actualAttendance: number;
      calculatedScore: number;
    }
  ) => {
    if (!session || !selectedGroupId || !bundle) return;
    const targetParticipant = bundle.participants.find(
      (p) => p.id === participantId
    );
    if (!targetParticipant) return;

    const existingBonuses = targetParticipant.admin_bonuses ?? [];
    const participationIndex = existingBonuses.findIndex(
      (b) => b.name.trim() === "班級參與度"
    );

    const nextBonuses: AdminBonusItem[] =
      participationIndex >= 0
        ? existingBonuses.map((b, idx) =>
            idx === participationIndex
              ? { ...b, name: "班級參與度", points: params.calculatedScore }
              : b
          )
        : [
            ...existingBonuses,
            {
              id:
                typeof crypto !== "undefined" &&
                typeof crypto.randomUUID === "function"
                  ? crypto.randomUUID()
                  : `bonus-${Date.now()}`,
              name: "班級參與度",
              points: params.calculatedScore,
            },
          ];

    const updated = await updateParticipantClassParticipation(
      session,
      selectedGroupId,
      participantId,
      {
        total_class_size: params.totalClassSize,
        actual_attendance: params.actualAttendance,
        admin_bonuses: nextBonuses,
      }
    );
    setSavedClassSizesByName((prev) => ({
      ...prev,
      [updated.name_or_class.trim()]: params.totalClassSize,
    }));
    await loadBundle(session, selectedGroupId);
  };

  const handleToggleParticipantOvertime = async (
    participantId: string,
    isOvertime: boolean
  ) => {
    if (!session || !selectedGroupId) return;
    await updateParticipantOvertime(session, selectedGroupId, participantId, isOvertime);
    await loadBundle(session, selectedGroupId);
  };

  const selectedGroup =
    groups.find((g) => g.id === selectedGroupId) ?? bundle?.group ?? null;

  useEffect(() => {
    if (!hydrated || !session) return;
    if (groups.length === 0) {
      setActiveTab("setup");
      lastAutoTabGroupRef.current = null;
      return;
    }
    if (selectedGroup && lastAutoTabGroupRef.current !== selectedGroup.id) {
      lastAutoTabGroupRef.current = selectedGroup.id;
      setActiveTab(selectedGroup.status === "draft" ? "setup" : "monitoring");
    }
  }, [hydrated, session, groups.length, selectedGroup]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-muted)] flex items-center justify-center text-sm font-medium">
        載入管理後台中...
      </div>
    );
  }

  if (!session) {
    return <AdminLoginGate onAuthenticated={setSession} />;
  }

  const selectedSummary =
    groupSummaries.find((s) => s.group.id === selectedGroupId) ?? null;
  const selectedSubmittedScoreCount =
    bundle && bundle.group.id === selectedGroupId
      ? bundle.submissions.length
      : (selectedSummary?.submittedScoreCount ?? 0);
  const selectedSubmittedJudgeCount =
    bundle && bundle.group.id === selectedGroupId
      ? new Set(bundle.submissions.map((s) => s.judge_id)).size
      : (selectedSummary?.submittedJudgeCount ?? 0);

  const activeGroupsCount = groups.filter((g) => g.status === "active").length;
  const settledGroupsCount = groups.filter((g) => g.status === "settled").length;
  const currentParticipantsCount =
    bundle && bundle.group.id === selectedGroupId
      ? bundle.participants.length
      : (selectedSummary?.participantCount ?? 0);
  const currentCompletedJudgesCount =
    selectedSummary?.completedJudgeCount ?? 0;
  const totalExpectedCells = currentParticipantsCount * globalJudgeCount;
  const currentProgressPct =
    totalExpectedCells > 0
      ? Math.min(100, Math.round((selectedSubmittedScoreCount / totalExpectedCells) * 100))
      : 0;

  const navItems: Array<{
    id: "monitoring" | "bonuses" | "setup";
    label: string;
    icon: typeof Activity;
    disabled: boolean;
  }> = [
    {
      id: "monitoring",
      label: "即時監控與結算",
      icon: Activity,
      disabled: !bundle && groups.length > 0,
    },
    {
      id: "bonuses",
      label: "行政加減分",
      icon: Award,
      disabled: !bundle,
    },
    {
      id: "setup",
      label: "組別與賽制設定",
      icon: LayoutDashboard,
      disabled: false,
    },
  ];

  const handleNavClick = (tabId: "monitoring" | "bonuses" | "setup") => {
    setActiveTab(tabId);
    setMobileMenuOpen(false);
  };

  const renderSidebarContent = (isMobile = false) => {
    const collapsed = !isMobile && sidebarCollapsed;
    return (
      <div className="flex flex-col h-full justify-between px-3.5 py-5">
        <div className="space-y-6">
          {/* Brand Logo */}
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[var(--brand-accent)] flex items-center justify-center text-white shrink-0 shadow-lg shadow-[#E85D2A]/30">
                <Sparkles className="w-5 h-5" aria-hidden="true" />
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">
                    才藝評分系統
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate">
                    Admin Console
                  </div>
                </div>
              )}
            </div>
            {isMobile ? (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="關閉選單"
                className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSidebarCollapsed((v) => !v)}
                aria-label={collapsed ? "展開側欄" : "收合側欄"}
                className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer shrink-0"
              >
                {collapsed ? (
                  <ChevronRight className="w-4 h-4" />
                ) : (
                  <ChevronLeft className="w-4 h-4" />
                )}
              </button>
            )}
          </div>

          {/* Primary Pill CTA ("匯入新組別 CSV") */}
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setShowCsvModal(true);
            }}
            title="匯入新組別 (CSV)"
            className={`w-full flex items-center gap-2.5 rounded-full bg-white hover:bg-zinc-100 text-[#0D0D0D] font-semibold text-xs transition shadow-md cursor-pointer ${
              collapsed ? "justify-center p-2" : "px-3 py-2.5"
            }`}
          >
            <span className="w-7 h-7 rounded-full bg-[var(--brand-accent)] text-white flex items-center justify-center shrink-0">
              <Plus className="w-4 h-4" aria-hidden="true" />
            </span>
            {!collapsed && <span className="truncate">匯入新組別 (CSV)</span>}
          </button>

          {/* Navigation Links */}
          <nav className="space-y-1.5" aria-label="管理端功能導覽">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.disabled}
                  onClick={() => handleNavClick(item.id)}
                  title={item.label}
                  className={`w-full flex items-center gap-3 rounded-full text-xs font-semibold transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                    collapsed ? "justify-center p-2.5" : "px-3.5 py-2.5"
                  } ${
                    isActive
                      ? "bg-white text-[#0D0D0D] shadow-sm"
                      : "text-zinc-400 hover:text-white hover:bg-zinc-900"
                  }`}
                >
                  <Icon
                    aria-hidden="true"
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? "text-[var(--brand-accent)]" : "text-zinc-400"
                    }`}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer */}
        <div className="pt-4 border-t border-zinc-800 space-y-2">
          <button
            type="button"
            onClick={handleLogout}
            title="登出管理端"
            className={`w-full flex items-center gap-2.5 rounded-full text-xs font-medium text-zinc-400 hover:text-white hover:bg-zinc-900 transition cursor-pointer ${
              collapsed ? "justify-center p-2.5" : "px-3.5 py-2.5"
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0 text-[#E85D2A]" />
            {!collapsed && <span>登出管理端</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)] flex">
      {/* Desktop Collapsible Obsidian Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-[var(--surface-inverse)] text-white sticky top-0 h-screen transition-[width] duration-200 z-40 ${
          sidebarCollapsed ? "w-20" : "w-64"
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex" role="dialog" aria-modal="true" aria-label="管理端導覽選單">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[82vw] bg-[var(--surface-inverse)] text-white h-full shadow-2xl z-10">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Warm Ivory Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <GroupSwitcherBar
          session={session}
          groups={groups}
          selectedGroupId={selectedGroupId}
          selectedGroup={selectedGroup}
          submittedJudgeCount={selectedSubmittedJudgeCount}
          submittedScoreCount={selectedSubmittedScoreCount}
          realtimeStatus={realtimeStatus}
          statusUpdating={statusUpdating}
          onSelectGroup={setSelectedGroupId}
          onOpenCsvImport={() => setShowCsvModal(true)}
          onActivateGroup={() => {
            void handleActivateGroup();
          }}
          onRevertToDraft={() => handleRevertToDraft()}
          onLogout={handleLogout}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 space-y-5">
          {globalError && <Alert variant="danger">{globalError}</Alert>}

          {/* KPI Summary Strip + 3-Tab Workspace Switcher */}
          <div className="flex flex-col gap-3.5">
            <section
              aria-label="比賽總覽指標"
              className="grid grid-cols-2 lg:grid-cols-4 gap-3"
            >
              <div className="bg-[var(--surface-elevated)] border border-[var(--border-default)] rounded-2xl px-4 py-3 shadow-2xs flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--ink-muted)]">比賽組別</div>
                  <div className="text-lg font-extrabold text-[var(--ink-primary)] tabular-nums leading-tight mt-0.5">
                    {groups.length}{" "}
                    <span className="text-xs font-medium text-[var(--ink-muted)]">
                      組（開放 {activeGroupsCount} · 結算 {settledGroupsCount}）
                    </span>
                  </div>
                </div>
                <div className="w-9 h-9 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
                  <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
                </div>
              </div>

              <div className="bg-[var(--surface-elevated)] border border-[var(--border-default)] rounded-2xl px-4 py-3 shadow-2xs flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--ink-muted)]">本組隊伍</div>
                  <div className="text-lg font-extrabold text-[var(--ink-primary)] tabular-nums leading-tight truncate mt-0.5">
                    {currentParticipantsCount}{" "}
                    <span className="text-xs font-medium text-[var(--ink-muted)]">
                      隊 · {selectedGroup ? selectedGroup.group_name : "未選取"}
                    </span>
                  </div>
                </div>
                <div className="w-9 h-9 rounded-xl bg-[var(--brand-accent-soft)] text-[var(--brand-accent)] flex items-center justify-center shrink-0">
                  <Award className="w-4 h-4" aria-hidden="true" />
                </div>
              </div>

              <div className="bg-[var(--surface-elevated)] border border-[var(--border-default)] rounded-2xl px-4 py-3 shadow-2xs flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--ink-muted)]">全場評審</div>
                  <div className="text-lg font-extrabold text-[var(--ink-primary)] tabular-nums leading-tight mt-0.5">
                    {currentCompletedJudgesCount} / {globalJudgeCount}{" "}
                    <span className="text-xs font-medium text-[var(--ink-muted)]">位完成</span>
                  </div>
                </div>
                <div className="w-9 h-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4" aria-hidden="true" />
                </div>
              </div>

              <div className="bg-[var(--surface-elevated)] border border-[var(--border-default)] rounded-2xl px-4 py-3 shadow-2xs flex items-center justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-muted)]">
                    <span>評分進度</span>
                    <span className="font-mono font-bold text-[var(--ink-primary)] tabular-nums">
                      {selectedSubmittedScoreCount}/{totalExpectedCells} ({currentProgressPct}%)
                    </span>
                  </div>
                  <div className="mt-2 w-full h-2 rounded-full bg-[var(--surface-muted)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--brand-accent)] rounded-full transition-[width] duration-300"
                      style={{ width: `${currentProgressPct}%` }}
                    />
                  </div>
                </div>
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <Activity className="w-4 h-4" aria-hidden="true" />
                </div>
              </div>
            </section>

            {/* 3-Tab Workspace Switcher */}
            <div
              role="tablist"
              aria-label="管理工作區分頁"
              className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-default)] shadow-2xs w-fit"
            >
              {navItems.map((tab) => {
                const Icon = tab.icon;
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    disabled={tab.disabled}
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      isSelected
                        ? "bg-[var(--surface-inverse)] text-white shadow-xs"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)]"
                    }`}
                  >
                    <Icon
                      aria-hidden="true"
                      className={`w-4 h-4 ${
                        isSelected ? "text-[var(--brand-accent)]" : "text-[var(--ink-muted)]"
                      }`}
                    />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 分頁內容區 */}
          {activeTab === "setup" && (
            <div className="space-y-4">
              <GroupRecordsPanel
                summaries={groupSummaries}
                selectedGroupId={selectedGroupId}
                loading={loadingSummaries}
                onRefresh={() => loadGroupsAndSelect(session, selectedGroupId ?? undefined)}
                onSelectGroup={setSelectedGroupId}
                onReorderGroups={handleReorderGroups}
                onActivateGroup={(gid) => handleActivateGroup(gid)}
                onRevertToDraft={(gid) => handleRevertToDraft(gid)}
                onDeleteGroup={handleDeleteGroup}
                onResetGroupScores={handleResetGroupScores}
                onRenameGroup={handleRenameGroup}
                onUnlockSettlement={handleUnlockSettlement}
              />

              <JudgeDispatchPanel
                globalJudgeCount={globalJudgeCount}
                onPreviewReduction={(targetCount) =>
                  previewGlobalJudgeReduction(session, targetCount)
                }
                onDispatchGlobalJudges={handleDispatchGlobalJudges}
              />

              {groups.length === 0 ? (
                <div className="bg-[var(--surface-elevated)] border border-[var(--border-default)] rounded-2xl p-8 text-center space-y-3 shadow-2xs">
                  <div className="flex items-center justify-center gap-2 text-base font-bold text-[var(--ink-primary)]">
                    <FolderOpen className="w-5 h-5 text-[var(--brand-accent)]" aria-hidden="true" />
                    <span>尚未建立任何比賽組別</span>
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    pill
                    onClick={() => setShowCsvModal(true)}
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>匯入新組別 (CSV)</span>
                  </Button>
                </div>
              ) : loadingBundle && !bundle ? (
                <div className="bg-[var(--surface-elevated)] border border-[var(--border-default)] rounded-2xl p-6 space-y-3">
                  <Skeleton className="h-5 w-44" />
                  <Skeleton className="h-11 w-full" />
                  <Skeleton className="h-11 w-full" />
                </div>
              ) : bundle ? (
                <CriteriaConfigPanel
                  groupId={bundle.group.id}
                  groupStatus={bundle.group.status}
                  criteria={bundle.criteria}
                  specialAwards={bundle.specialAwards}
                  onSaveCriteria={handleSaveCriteria}
                  onAddSpecialAward={handleAddSpecialAward}
                  onRemoveSpecialAward={handleRemoveSpecialAward}
                />
              ) : null}
            </div>
          )}

          {activeTab === "bonuses" && (
            <div>
              {loadingBundle && !bundle ? (
                <div className="bg-[var(--surface-elevated)] border border-[var(--border-default)] rounded-2xl p-6 space-y-3">
                  <Skeleton className="h-5 w-48" />
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : bundle ? (
                <ParticipantBonusPanel
                  groupId={bundle.group.id}
                  groupStatus={bundle.group.status}
                  participants={bundle.participants}
                  bonusPresets={bundle.group.bonus_presets ?? []}
                  enableClassParticipation={Boolean(
                    bundle.group.enable_class_participation
                  )}
                  classParticipationMaxPoints={Number(
                    bundle.group.class_participation_max_points ?? 5
                  )}
                  savedClassSizesByName={savedClassSizesByName}
                  onUpdateClassParticipationConfig={
                    handleUpdateClassParticipationConfig
                  }
                  onSaveParticipantClassSize={handleSaveParticipantClassSize}
                  onApplyClassParticipationBonus={
                    handleApplyClassParticipationBonus
                  }
                  onUpdateBonusPresets={handleUpdateBonusPresets}
                  onUpdateBonuses={handleUpdateParticipantBonuses}
                  onToggleOvertime={handleToggleParticipantOvertime}
                  onDeleteParticipant={handleDeleteParticipant}
                />
              ) : null}
            </div>
          )}

          {activeTab === "monitoring" && (
            <div>
              {groups.length === 0 ? (
                <div className="bg-[var(--surface-elevated)] border border-[var(--border-default)] rounded-2xl p-8 text-center space-y-3 shadow-2xs">
                  <div className="text-sm font-bold text-[var(--ink-primary)]">尚未建立比賽組別</div>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    pill
                    onClick={() => setShowCsvModal(true)}
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>匯入新組別 (CSV)</span>
                  </Button>
                </div>
              ) : loadingBundle && !bundle ? (
                <div className="bg-[var(--surface-elevated)] border border-[var(--border-default)] rounded-2xl p-6 space-y-3">
                  <Skeleton className="h-5 w-52" />
                  <Skeleton className="h-28 w-full" />
                </div>
              ) : bundle ? (
                <MonitoringAndSettlePanel
                  mode={session.mode}
                  globalJudgeCount={globalJudgeCount}
                  group={bundle.group}
                  criteria={bundle.criteria}
                  specialAwards={bundle.specialAwards}
                  participants={bundle.participants}
                  judges={bundle.judges}
                  submissions={bundle.submissions}
                  scoreItems={bundle.scoreItems}
                  settlementResults={bundle.settlementResults}
                  onRefresh={async () => {
                    await Promise.all([
                      loadBundle(session, bundle.group.id),
                      loadGroupSummaries(session),
                    ]);
                  }}
                  onPersistSettlement={handlePersistSettlement}
                  onLoadWebhookUrl={() => fetchWebhookUrlSetting(session)}
                  onSaveWebhookUrl={(url) => saveWebhookUrlSetting(session, url)}
                  onSimulateScore={handleSimulateScore}
                  onResetJudgeProgress={handleResetJudgeProgress}
                />
              ) : null}
            </div>
          )}
        </main>
      </div>

      {showCsvModal && (
        <CsvImportModal
          existingGroupNames={groups.map((g) => g.group_name)}
          onClose={() => setShowCsvModal(false)}
          onCreateGroup={handleCreateGroup}
        />
      )}
    </div>
  );
}
