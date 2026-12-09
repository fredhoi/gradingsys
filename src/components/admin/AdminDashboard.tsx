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
  dispatchAnonymousJudges,
  fetchAllGroups,
  fetchGroupBundle,
  fetchWebhookUrlSetting,
  loadAdminSession,
  persistSettlementResults,
  removeSpecialAward,
  saveGroupCriteria,
  saveWebhookUrlSetting,
  simulateDemoJudgeSubmission,
  subscribeToGroupRealtime,
  updateGroupBonusPresets,
  updateGroupStatus,
  updateParticipantBonuses,
  updateParticipantOvertime,
  type AdminSession,
  type CsvParticipantInput,
  type GroupBundle,
  type RealtimeStatus,
} from "./supabaseAdminClient";
import { AdminLoginGate } from "./AdminLoginGate";
import { GroupSwitcherBar } from "./GroupSwitcherBar";
import { CsvImportModal } from "./CsvImportModal";
import { CriteriaConfigPanel } from "./CriteriaConfigPanel";
import { JudgeDispatchPanel } from "./JudgeDispatchPanel";
import { ParticipantBonusPanel } from "./ParticipantBonusPanel";
import { MonitoringAndSettlePanel } from "./MonitoringAndSettlePanel";

export function AdminDashboard() {
  const [session, setSession] = useState<AdminSession | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const [groups, setGroups] = useState<CompetitionGroupRow[]>([]);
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

  const loadGroupsAndSelect = useCallback(
    async (activeSession: AdminSession, preferredGroupId?: string) => {
      setGlobalError(null);
      try {
        const list = await fetchAllGroups(activeSession);
        setGroups(list);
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
      },
      setRealtimeStatus
    );

    return () => {
      unsubscribe();
    };
  }, [session, selectedGroupId, loadBundle]);

  const handleLogout = () => {
    clearAdminSession();
    setSession(null);
    setGroups([]);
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

  const handleActivateGroup = async () => {
    if (!session || !selectedGroupId) return;
    setStatusUpdating(true);
    setGlobalError(null);
    try {
      await updateGroupStatus(session, selectedGroupId, "active");
      await loadGroupsAndSelect(session, selectedGroupId);
      await loadBundle(session, selectedGroupId);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : "無法開放組別評分。");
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

  const handleDispatchJudges = async (
    count: number,
    confirmDeleteScored = false
  ) => {
    if (!session || !selectedGroupId) return;
    await dispatchAnonymousJudges(
      session,
      selectedGroupId,
      count,
      confirmDeleteScored
    );
    await loadBundle(session, selectedGroupId);
  };

  const handleUpdateBonusPresets = async (presets: AdminBonusItem[]) => {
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
    await loadBundle(session, selectedGroupId);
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

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <GroupSwitcherBar
        session={session}
        groups={groups}
        selectedGroupId={selectedGroupId}
        selectedGroup={selectedGroup}
        realtimeStatus={realtimeStatus}
        statusUpdating={statusUpdating}
        onSelectGroup={setSelectedGroupId}
        onOpenCsvImport={() => setShowCsvModal(true)}
        onActivateGroup={handleActivateGroup}
        onLogout={handleLogout}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {globalError && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{globalError}</span>
          </div>
        )}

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
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <CriteriaConfigPanel
                groupId={bundle.group.id}
                groupStatus={bundle.group.status}
                criteria={bundle.criteria}
                specialAwards={bundle.specialAwards}
                onSaveCriteria={handleSaveCriteria}
                onAddSpecialAward={handleAddSpecialAward}
                onRemoveSpecialAward={handleRemoveSpecialAward}
              />

              <JudgeDispatchPanel
                groupId={bundle.group.id}
                groupName={bundle.group.group_name}
                groupStatus={bundle.group.status}
                judges={bundle.judges}
                submissions={bundle.submissions}
                onDispatchJudges={handleDispatchJudges}
              />
            </div>

            <ParticipantBonusPanel
              groupStatus={bundle.group.status}
              participants={bundle.participants}
              bonusPresets={bundle.group.bonus_presets ?? []}
              onUpdateBonusPresets={handleUpdateBonusPresets}
              onUpdateBonuses={handleUpdateParticipantBonuses}
              onToggleOvertime={handleToggleParticipantOvertime}
            />

            <MonitoringAndSettlePanel
              mode={session.mode}
              group={bundle.group}
              criteria={bundle.criteria}
              specialAwards={bundle.specialAwards}
              participants={bundle.participants}
              judges={bundle.judges}
              submissions={bundle.submissions}
              scoreItems={bundle.scoreItems}
              settlementResults={bundle.settlementResults}
              onRefresh={() => loadBundle(session, bundle.group.id)}
              onPersistSettlement={handlePersistSettlement}
              onLoadWebhookUrl={() => fetchWebhookUrlSetting(session)}
              onSaveWebhookUrl={(url) => saveWebhookUrlSetting(session, url)}
              onSimulateScore={handleSimulateScore}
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
