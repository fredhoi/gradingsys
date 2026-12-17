"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Award,
  FolderOpen,
  Layers,
  Plus,
  Sliders,
  Users,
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
  const [activeTab, setActiveTab] = useState<
    "monitoring" | "bonuses" | "criteria" | "groups"
  >("monitoring");
  const [manageView, setManageView] = useState<"groups" | "judges">("groups");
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
      setActiveTab("groups");
      lastAutoTabGroupRef.current = null;
      return;
    }
    if (selectedGroup && lastAutoTabGroupRef.current !== selectedGroup.id) {
      lastAutoTabGroupRef.current = selectedGroup.id;
      setActiveTab(selectedGroup.status === "draft" ? "criteria" : "monitoring");
    }
  }, [hydrated, session, groups.length, selectedGroup]);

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
    id: "monitoring" | "bonuses" | "criteria" | "groups";
    label: string;
    icon: typeof Activity;
    disabled: boolean;
  }> = [
    {
      id: "monitoring",
      label: "監控與結算",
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
      id: "criteria",
      label: "評分標準",
      icon: Sliders,
      disabled: !bundle && groups.length > 0,
    },
    {
      id: "groups",
      label: "組別與評審",
      icon: Layers,
      disabled: false,
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)] flex flex-col">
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
      />

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 space-y-4">
        {globalError && <Alert variant="danger">{globalError}</Alert>}

        {/* Unified Compact Navigation + Inline Progress Strip */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div
            role="tablist"
            aria-label="管理工作區分頁"
            className="inline-flex flex-wrap gap-1 p-1 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-default)] shadow-2xs w-fit"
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
                  className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    isSelected
                      ? "bg-[var(--surface-inverse)] text-white shadow-2xs"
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

          {selectedGroup && (
            <div
              aria-label="目前組別進度摘要"
              className="flex flex-wrap items-center gap-3 px-4 py-2 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-default)] text-xs text-[var(--ink-muted)] shadow-2xs"
            >
              <span>
                隊伍 <strong className="text-[var(--ink-primary)] tabular-nums">{currentParticipantsCount}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                評審完成{" "}
                <strong className="text-[var(--ink-primary)] tabular-nums">
                  {currentCompletedJudgesCount}/{globalJudgeCount}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <div className="flex items-center gap-2">
                <div className="w-16 h-1.5 rounded-full bg-[var(--surface-muted)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--brand-accent)] rounded-full transition-[width] duration-300"
                    style={{ width: `${currentProgressPct}%` }}
                  />
                </div>
                <strong className="font-mono text-[var(--ink-primary)] tabular-nums">
                  {currentProgressPct}%
                </strong>
              </div>
            </div>
          )}
        </div>

        {/* Tab 1: 監控與結算 */}
        {activeTab === "monitoring" && (
          <div>
            {groups.length === 0 ? (
              <div className="bg-[var(--surface-elevated)] border border-[var(--border-default)] rounded-2xl p-8 text-center space-y-3 shadow-2xs">
                <div className="text-sm font-bold text-[var(--ink-primary)]">
                  尚未建立比賽組別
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

        {/* Tab 2: 行政加減分 */}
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

        {/* Tab 3: 評分標準與單項獎 */}
        {activeTab === "criteria" && (
          <div>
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

        {/* Tab 4: 組別與評審（單一聚焦檢視） */}
        {activeTab === "groups" && (
          <div className="space-y-4">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-default)]">
              <button
                type="button"
                onClick={() => setManageView("groups")}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  manageView === "groups"
                    ? "bg-[var(--brand-accent-soft)] text-[var(--brand-accent-ink)]"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span>組別列表（{groups.length}）</span>
              </button>
              <button
                type="button"
                onClick={() => setManageView("judges")}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  manageView === "judges"
                    ? "bg-[var(--brand-accent-soft)] text-[var(--brand-accent-ink)]"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                <span>評審派發與 QR 桌卡（{globalJudgeCount} 位）</span>
              </button>
            </div>

            {manageView === "groups" ? (
              <GroupRecordsPanel
                summaries={groupSummaries}
                selectedGroupId={selectedGroupId}
                loading={loadingSummaries}
                onRefresh={() =>
                  loadGroupsAndSelect(session, selectedGroupId ?? undefined)
                }
                onSelectGroup={setSelectedGroupId}
                onReorderGroups={handleReorderGroups}
                onActivateGroup={(gid) => handleActivateGroup(gid)}
                onRevertToDraft={(gid) => handleRevertToDraft(gid)}
                onDeleteGroup={handleDeleteGroup}
                onResetGroupScores={handleResetGroupScores}
                onRenameGroup={handleRenameGroup}
                onUnlockSettlement={handleUnlockSettlement}
              />
            ) : (
              <JudgeDispatchPanel
                globalJudgeCount={globalJudgeCount}
                onPreviewReduction={(targetCount) =>
                  previewGlobalJudgeReduction(session, targetCount)
                }
                onDispatchGlobalJudges={handleDispatchGlobalJudges}
              />
            )}
          </div>
        )}
      </main>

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
