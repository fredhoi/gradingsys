"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, FolderOpen, Plus } from "lucide-react";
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
  updateGroupStatus,
  updateParticipantBonuses,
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
  const [loadingSummaries, setLoadingSummaries] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [bundle, setBundle] = useState<GroupBundle | null>(null);
  const [loadingBundle, setLoadingBundle] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const [realtimeStatus, setRealtimeStatus] =
    useState<RealtimeStatus>("disconnected");
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [showCsvModal, setShowCsvModal] = useState(false);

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
        const [list, summaries, judgeCount] = await Promise.all([
          fetchAllGroups(activeSession),
          fetchGroupRecordSummaries(activeSession).catch(() => null),
          fetchGlobalJudgeCount(activeSession).catch(() => null),
        ]);
        setGroups(list);
        if (summaries) {
          setGroupSummaries(summaries);
        }
        if (typeof judgeCount === "number") {
          setGlobalJudgeCount(judgeCount);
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

  const handleToggleParticipantOvertime = async (
    participantId: string,
    isOvertime: boolean
  ) => {
    if (!session || !selectedGroupId) return;
    await updateParticipantOvertime(session, selectedGroupId, participantId, isOvertime);
    await loadBundle(session, selectedGroupId);
  };

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-400 flex items-center justify-center text-sm">
        載入管理後台中...
      </div>
    );
  }

  if (!session) {
    return <AdminLoginGate onAuthenticated={setSession} />;
  }

  const selectedGroup =
    groups.find((g) => g.id === selectedGroupId) ?? bundle?.group ?? null;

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

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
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

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {globalError && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{globalError}</span>
          </div>
        )}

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
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center space-y-4">
            <FolderOpen className="w-12 h-12 text-slate-600 mx-auto" />
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-white">尚未建立任何比賽組別</h2>
              <p className="text-xs text-slate-400">
                請點擊上方「匯入新組別 (CSV)」上傳參賽者名單，建立第一個獨立比賽組別。
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCsvModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition"
            >
              <Plus className="w-4 h-4" />
              匯入新組別 (CSV)
            </button>
          </div>
        ) : loadingBundle && !bundle ? (
          <div className="p-12 text-center text-sm text-slate-400">
            載入組別資料中...
          </div>
        ) : bundle ? (
          <>
            <CriteriaConfigPanel
              groupId={bundle.group.id}
              groupStatus={bundle.group.status}
              criteria={bundle.criteria}
              specialAwards={bundle.specialAwards}
              onSaveCriteria={handleSaveCriteria}
              onAddSpecialAward={handleAddSpecialAward}
              onRemoveSpecialAward={handleRemoveSpecialAward}
            />

            <ParticipantBonusPanel
              groupStatus={bundle.group.status}
              participants={bundle.participants}
              bonusPresets={bundle.group.bonus_presets ?? []}
              onUpdateBonusPresets={handleUpdateBonusPresets}
              onUpdateBonuses={handleUpdateParticipantBonuses}
              onToggleOvertime={handleToggleParticipantOvertime}
              onDeleteParticipant={handleDeleteParticipant}
            />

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
          </>
        ) : null}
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
