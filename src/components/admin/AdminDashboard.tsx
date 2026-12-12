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

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-[#EFEAE6] text-[#6B6560] flex items-center justify-center text-sm font-medium">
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
              <div className="w-10 h-10 rounded-full bg-[#E85D2A] flex items-center justify-center text-white shrink-0 shadow-lg shadow-[#E85D2A]/30">
                <Sparkles className="w-5 h-5" />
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
            <span className="w-7 h-7 rounded-full bg-[#E85D2A] text-white flex items-center justify-center shrink-0">
              <Plus className="w-4 h-4" />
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
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? "text-[#E85D2A]" : "text-zinc-400"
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
    <div className="min-h-screen bg-[#EFEAE6] text-[#1A1A1A] flex">
      {/* Desktop Collapsible Black Sidebar (Promage Style) */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-[#0D0D0D] text-white sticky top-0 h-screen transition-all duration-200 z-40 ${
          sidebarCollapsed ? "w-20" : "w-64"
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-[#0D0D0D] text-white h-full shadow-2xl z-10">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Warm Sand Workspace */}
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

        <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-4 space-y-4">
          {globalError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{globalError}</span>
            </div>
          )}

          {/* 精簡單列 KPI 摘要膠囊條 + 工作區三頁籤切換 */}
          <div className="flex flex-col gap-3">
            <section
              aria-label="比賽總覽指標"
              className="grid grid-cols-2 lg:grid-cols-4 gap-2.5"
            >
              <div className="bg-white border border-[#E7DFD8] rounded-xl px-3.5 py-2.5 shadow-xs flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#6B6560]">比賽組別</div>
                  <div className="text-lg font-bold text-[#1A1A1A] tabular-nums leading-tight">
                    {groups.length}{" "}
                    <span className="text-[11px] font-medium text-[#6B6560]">
                      組（開放 {activeGroupsCount} · 結算 {settledGroupsCount}）
                    </span>
                  </div>
                </div>
                <div className="w-8 h-8 rounded-full bg-[#EDE9FE] text-[#7C3AED] flex items-center justify-center shrink-0">
                  <LayoutDashboard className="w-4 h-4" />
                </div>
              </div>

              <div className="bg-white border border-[#E7DFD8] rounded-xl px-3.5 py-2.5 shadow-xs flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#6B6560]">本組隊伍</div>
                  <div className="text-lg font-bold text-[#1A1A1A] tabular-nums leading-tight truncate">
                    {currentParticipantsCount}{" "}
                    <span className="text-[11px] font-medium text-[#6B6560]">
                      隊 · {selectedGroup ? selectedGroup.group_name : "未選取"}
                    </span>
                  </div>
                </div>
                <div className="w-8 h-8 rounded-full bg-[#FFEDD5] text-[#E85D2A] flex items-center justify-center shrink-0">
                  <Award className="w-4 h-4" />
                </div>
              </div>

              <div className="bg-white border border-[#E7DFD8] rounded-xl px-3.5 py-2.5 shadow-xs flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#6B6560]">全場評審</div>
                  <div className="text-lg font-bold text-[#1A1A1A] tabular-nums leading-tight">
                    {currentCompletedJudgesCount} / {globalJudgeCount}{" "}
                    <span className="text-[11px] font-medium text-[#6B6560]">位完成</span>
                  </div>
                </div>
                <div className="w-8 h-8 rounded-full bg-[#DBEAFE] text-[#2563EB] flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4" />
                </div>
              </div>

              <div className="bg-white border border-[#E7DFD8] rounded-xl px-3.5 py-2.5 shadow-xs flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between text-[11px] font-medium text-[#6B6560]">
                    <span>評分進度</span>
                    <span className="font-mono font-bold text-[#1A1A1A] tabular-nums">
                      {selectedSubmittedScoreCount}/{totalExpectedCells} ({currentProgressPct}%)
                    </span>
                  </div>
                  <div className="mt-1.5 w-full h-1.5 rounded-full bg-[#EFEAE6] overflow-hidden">
                    <div
                      className="h-full bg-[#E85D2A] rounded-full transition-all duration-300"
                      style={{ width: `${currentProgressPct}%` }}
                    />
                  </div>
                </div>
                <div className="w-8 h-8 rounded-full bg-[#FEF9C3] text-[#CA8A04] flex items-center justify-center shrink-0">
                  <Activity className="w-4 h-4" />
                </div>
              </div>
            </section>

            {/* 三頁籤工作區切換器（1 次點擊直達，免去長距離垂直捲動） */}
            <div
              role="tablist"
              aria-label="管理工作區分頁"
              className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-white border border-[#E7DFD8] shadow-xs w-fit"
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
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      isSelected
                        ? "bg-[#0D0D0D] text-white shadow-xs"
                        : "text-[#6B6560] hover:text-[#1A1A1A] hover:bg-[#FAF7F5]"
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 ${
                        isSelected ? "text-[#E85D2A]" : "text-[#8C847D]"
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
                <div className="bg-white border border-[#E7DFD8] rounded-2xl p-6 text-center space-y-3 shadow-xs">
                  <div className="flex items-center justify-center gap-2 text-base font-bold text-[#1A1A1A]">
                    <FolderOpen className="w-5 h-5 text-[#E85D2A]" />
                    <span>尚未建立任何比賽組別</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCsvModal(true)}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#E85D2A] hover:bg-[#D14D1D] text-white text-xs font-semibold transition cursor-pointer shadow-sm"
                  >
                    <Plus className="w-4 h-4" />
                    匯入新組別 (CSV)
                  </button>
                </div>
              ) : loadingBundle && !bundle ? (
                <div className="bg-white border border-[#E7DFD8] rounded-2xl p-6 space-y-3 animate-pulse">
                  <div className="h-5 w-44 rounded bg-[#EFEAE6]" />
                  <div className="h-10 w-full rounded-xl bg-[#FAF7F5]" />
                  <div className="h-10 w-full rounded-xl bg-[#FAF7F5]" />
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
                <div className="bg-white border border-[#E7DFD8] rounded-2xl p-6 space-y-3 animate-pulse">
                  <div className="h-5 w-48 rounded bg-[#EFEAE6]" />
                  <div className="h-14 w-full rounded-xl bg-[#FAF7F5]" />
                  <div className="h-14 w-full rounded-xl bg-[#FAF7F5]" />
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
                <div className="bg-white border border-[#E7DFD8] rounded-2xl p-6 text-center space-y-3 shadow-xs">
                  <div className="text-sm font-bold text-[#1A1A1A]">尚未建立比賽組別</div>
                  <button
                    type="button"
                    onClick={() => setShowCsvModal(true)}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#E85D2A] hover:bg-[#D14D1D] text-white text-xs font-semibold transition cursor-pointer shadow-sm"
                  >
                    <Plus className="w-4 h-4" />
                    匯入新組別 (CSV)
                  </button>
                </div>
              ) : loadingBundle && !bundle ? (
                <div className="bg-white border border-[#E7DFD8] rounded-2xl p-6 space-y-3 animate-pulse">
                  <div className="h-5 w-52 rounded bg-[#EFEAE6]" />
                  <div className="h-28 w-full rounded-xl bg-[#FAF7F5]" />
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
