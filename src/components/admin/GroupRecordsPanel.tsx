"use client";

import React, { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FolderKanban,
  GripVertical,
  Lock,
  Pencil,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Trash2,
  Unlock,
  Users,
} from "lucide-react";
import type { GroupStatus } from "@/types/database";
import type { GroupRecordSummary } from "./supabaseAdminClient";
import { AdminConfirmModal } from "./AdminConfirmModal";

interface GroupRecordsPanelProps {
  summaries: GroupRecordSummary[];
  selectedGroupId: string | null;
  loading?: boolean;
  onRefresh: () => Promise<void>;
  onSelectGroup: (groupId: string) => void;
  onReorderGroups: (orderedGroupIds: string[]) => Promise<void>;
  onActivateGroup: (groupId: string) => Promise<void>;
  onRevertToDraft: (groupId: string) => Promise<void>;
  onDeleteGroup: (groupId: string) => Promise<void>;
  onResetGroupScores: (groupId: string) => Promise<void>;
  onRenameGroup: (groupId: string, newName: string) => Promise<void>;
  onUnlockSettlement: (groupId: string) => Promise<void>;
}

type PendingModalAction =
  | { type: "delete"; summary: GroupRecordSummary }
  | { type: "reset"; summary: GroupRecordSummary }
  | { type: "unlock"; summary: GroupRecordSummary }
  | { type: "revert"; summary: GroupRecordSummary }
  | { type: "activate"; summary: GroupRecordSummary }
  | { type: "rename"; summary: GroupRecordSummary; nameInput: string };

const STATUS_BADGE: Record<
  GroupStatus,
  { label: string; className: string; icon: React.ReactNode }
> = {
  draft: {
    label: "準備中",
    className: "bg-amber-500/15 text-amber-700 border-amber-500/30",
    icon: <Clock className="w-3 h-3" />,
  },
  active: {
    label: "進行中",
    className: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
    icon: <PlayCircle className="w-3 h-3" />,
  },
  settled: {
    label: "已結算",
    className: "bg-[var(--brand-accent-soft)] text-[var(--brand-accent-ink)] border-[#E85D2A]/30",
    icon: <Lock className="w-3 h-3" />,
  },
};

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("zh-TW", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function GroupRecordsPanel({
  summaries,
  selectedGroupId,
  loading = false,
  onRefresh,
  onSelectGroup,
  onReorderGroups,
  onActivateGroup,
  onRevertToDraft,
  onDeleteGroup,
  onResetGroupScores,
  onRenameGroup,
  onUnlockSettlement,
}: GroupRecordsPanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [reorderError, setReorderError] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    position: "before" | "after";
  } | null>(null);
  const [pendingAction, setPendingAction] =
    useState<PendingModalAction | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const commitReorder = async (nextIds: string[]) => {
    setReordering(true);
    setReorderError(null);
    try {
      await onReorderGroups(nextIds);
    } catch (err) {
      setReorderError(err instanceof Error ? err.message : "調整組別順序失敗。");
    } finally {
      setReordering(false);
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (
      reordering ||
      targetIndex < 0 ||
      targetIndex >= summaries.length
    ) {
      return;
    }

    const nextIds = summaries.map((s) => s.group.id);
    const tmp = nextIds[index];
    nextIds[index] = nextIds[targetIndex];
    nextIds[targetIndex] = tmp;

    await commitReorder(nextIds);
  };

  const handleDragStart = (
    e: React.DragEvent<HTMLTableRowElement>,
    groupId: string
  ) => {
    if (reordering || summaries.length <= 1) {
      e.preventDefault();
      return;
    }
    setDraggingId(groupId);
    setDropTarget(null);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", groupId);
  };

  const handleDragOverRow = (
    e: React.DragEvent<HTMLTableRowElement>,
    targetGroupId: string
  ) => {
    if (!draggingId || draggingId === targetGroupId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const rect = e.currentTarget.getBoundingClientRect();
    const position: "before" | "after" =
      e.clientY - rect.top < rect.height / 2 ? "before" : "after";
    setDropTarget((prev) =>
      prev && prev.id === targetGroupId && prev.position === position
        ? prev
        : { id: targetGroupId, position }
    );
  };

  const handleDropOnRow = async (
    e: React.DragEvent<HTMLTableRowElement>,
    targetGroupId: string
  ) => {
    e.preventDefault();
    const sourceId = draggingId || e.dataTransfer.getData("text/plain");
    const targetInfo = dropTarget;
    setDraggingId(null);
    setDropTarget(null);

    if (!sourceId || sourceId === targetGroupId || reordering) return;

    const currentIds = summaries.map((s) => s.group.id);
    const withoutSource = currentIds.filter((id) => id !== sourceId);
    if (withoutSource.length === currentIds.length) return;

    const targetIndex = withoutSource.indexOf(targetGroupId);
    if (targetIndex === -1) return;

    const insertPos =
      targetInfo && targetInfo.id === targetGroupId && targetInfo.position === "after"
        ? targetIndex + 1
        : targetIndex;

    const nextIds = [...withoutSource];
    nextIds.splice(insertPos, 0, sourceId);

    if (nextIds.every((id, i) => id === currentIds[i])) return;
    await commitReorder(nextIds);
  };

  const handleDragEnd = () => {
    setDraggingId(null);
    setDropTarget(null);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!pendingAction) return;
    setActionBusy(true);
    setActionError(null);
    try {
      if (pendingAction.type === "delete") {
        await onDeleteGroup(pendingAction.summary.group.id);
      } else if (pendingAction.type === "reset") {
        await onResetGroupScores(pendingAction.summary.group.id);
      } else if (pendingAction.type === "unlock") {
        await onUnlockSettlement(pendingAction.summary.group.id);
      } else if (pendingAction.type === "revert") {
        await onRevertToDraft(pendingAction.summary.group.id);
      } else if (pendingAction.type === "activate") {
        await onActivateGroup(pendingAction.summary.group.id);
      } else if (pendingAction.type === "rename") {
        await onRenameGroup(
          pendingAction.summary.group.id,
          pendingAction.nameInput
        );
      }
      setPendingAction(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "操作失敗，請稍後再試。");
    } finally {
      setActionBusy(false);
    }
  };

  const openModal = (action: PendingModalAction) => {
    setActionError(null);
    setPendingAction(action);
  };

  return (
    <section className="bg-white border border-[var(--border-default)] rounded-2xl overflow-hidden">
      <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] bg-white/90">
        <div className="flex items-center gap-2.5">
          <FolderKanban className="w-5 h-5 text-[var(--brand-accent)]" />
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-[var(--ink-primary)]">組別紀錄管理</h2>
              <span className="px-2 py-0.5 rounded-full bg-[var(--surface-muted)] border border-[var(--border-strong)] text-[11px] font-semibold text-[var(--ink-secondary)]">
                共 {summaries.length} 個組別
              </span>
            </div>
            <p className="text-xs text-[var(--ink-muted)]">
              切換組別、拖曳調整順序、狀態管理與紀錄重設
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={refreshing || loading}
            onClick={handleRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--surface-muted)] hover:bg-[var(--border-default)] disabled:opacity-50 text-xs font-semibold text-[var(--ink-primary)] transition"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing || loading ? "animate-spin" : ""}`}
            />
            更新總覽
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--surface-muted)] hover:bg-[var(--border-default)] text-xs font-semibold text-[var(--ink-secondary)] transition"
          >
            {collapsed ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                展開列表
              </>
            ) : (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                收合
              </>
            )}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-4 sm:p-5 space-y-3">
          {reorderError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 text-xs">
              {reorderError}
            </div>
          )}
          {summaries.length === 0 ? (
            <div className="p-6 text-center rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-default)] text-xs text-[var(--ink-muted)]">
              目前資料庫尚無任何組別紀錄。
            </div>
          ) : (
            <div className="overflow-x-auto border border-[var(--border-default)] rounded-xl bg-[var(--surface-subtle)]">
              <table className="w-full text-left text-xs">
                <thead className="bg-white text-[var(--ink-secondary)] border-b border-[var(--border-default)]">
                  <tr>
                    <th className="px-3.5 py-3 font-semibold whitespace-nowrap">
                      出場序號
                    </th>
                    <th className="px-4 py-3 font-semibold">組別名稱</th>
                    <th className="px-3.5 py-3 font-semibold whitespace-nowrap">
                      建立時間
                    </th>
                    <th className="px-3.5 py-3 font-semibold text-center whitespace-nowrap">
                      參賽隊伍
                    </th>
                    <th className="px-3.5 py-3 font-semibold text-center whitespace-nowrap">
                      評審席次
                    </th>
                    <th className="px-3.5 py-3 font-semibold text-center whitespace-nowrap">
                      已完成評分人數
                    </th>
                    <th className="px-3.5 py-3 font-semibold text-center whitespace-nowrap">
                      狀態
                    </th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">
                      組別管理操作
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {summaries.map((item, idx) => {
                    const { group } = item;
                    const isSelected = group.id === selectedGroupId;
                    const isDragging = draggingId === group.id;
                    const isDropBefore =
                      dropTarget?.id === group.id &&
                      dropTarget.position === "before" &&
                      !isDragging;
                    const isDropAfter =
                      dropTarget?.id === group.id &&
                      dropTarget.position === "after" &&
                      !isDragging;
                    const dropShadowClass = isDropBefore
                      ? "[&>td]:shadow-[inset_0_3px_0_0_#38bdf8] bg-sky-950/25"
                      : isDropAfter
                        ? "[&>td]:shadow-[inset_0_-3px_0_0_#38bdf8] bg-sky-950/25"
                        : "";
                    const badge = STATUS_BADGE[group.status];

                    return (
                      <tr
                        key={group.id}
                        draggable={!reordering && summaries.length > 1}
                        onDragStart={(e) => handleDragStart(e, group.id)}
                        onDragOver={(e) => handleDragOverRow(e, group.id)}
                        onDrop={(e) => {
                          void handleDropOnRow(e, group.id);
                        }}
                        onDragEnd={handleDragEnd}
                        onClick={() => onSelectGroup(group.id)}
                        className={`cursor-pointer transition ${
                          isDragging
                            ? "opacity-45 ring-2 ring-indigo-400 bg-indigo-950/50"
                            : isSelected
                              ? "bg-indigo-950/35 hover:bg-indigo-950/45"
                              : "hover:bg-[var(--surface-subtle)]"
                        } ${dropShadowClass}`}
                      >
                        <td
                          className="px-3.5 py-3 whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <span
                              className={`inline-flex items-center justify-center p-1 rounded-md text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition ${
                                summaries.length > 1 && !reordering
                                  ? "cursor-grab active:cursor-grabbing"
                                  : "opacity-30 cursor-not-allowed"
                              }`}
                              title="按住拖曳調整組別順序"
                              aria-label={`拖曳排序 ${group.group_name}`}
                            >
                              <GripVertical className="w-4 h-4" />
                            </span>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[var(--surface-muted)] border border-[var(--border-strong)] font-mono font-bold text-[11px] text-amber-700">
                              第 {idx + 1} 組
                            </span>
                            <div className="inline-flex items-center gap-0.5">
                              <button
                                type="button"
                                disabled={idx === 0 || reordering}
                                onClick={() => void handleMove(idx, -1)}
                                aria-label={`上移 ${group.group_name}`}
                                title="上移（提前出場順序）"
                                className="p-1 rounded-md bg-[var(--surface-muted)] hover:bg-[var(--border-default)] disabled:opacity-30 disabled:cursor-not-allowed text-[var(--ink-primary)] transition"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={
                                  idx === summaries.length - 1 || reordering
                                }
                                onClick={() => void handleMove(idx, 1)}
                                aria-label={`下移 ${group.group_name}`}
                                title="下移（延後出場順序）"
                                className="p-1 rounded-md bg-[var(--surface-muted)] hover:bg-[var(--border-default)] disabled:opacity-30 disabled:cursor-not-allowed text-[var(--ink-primary)] transition"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-[var(--ink-primary)]">
                              {group.group_name}
                            </span>
                            {isSelected && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-500/20 border border-indigo-400/40 text-[var(--brand-accent-ink)] text-[10px] font-bold">
                                <CheckCircle2 className="w-3 h-3" />
                                目前操作
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 text-[var(--ink-muted)] font-mono whitespace-nowrap">
                          {formatDateTime(group.created_at)}
                        </td>
                        <td className="px-3.5 py-3 text-center font-mono font-semibold text-[var(--ink-primary)] whitespace-nowrap">
                          {item.participantCount} 隊
                        </td>
                        <td className="px-3.5 py-3 text-center font-mono font-semibold text-[var(--ink-primary)] whitespace-nowrap">
                          {item.judgeSeatCount} 位
                        </td>
                        <td className="px-3.5 py-3 text-center whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-[var(--border-default)] font-mono text-[var(--ink-primary)]">
                            <Users className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                            {item.completedJudgeCount} / {item.judgeSeatCount} 位
                          </span>
                        </td>
                        <td className="px-3.5 py-3 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${badge.className}`}
                          >
                            {badge.icon}
                            {badge.label}
                          </span>
                        </td>
                        <td
                          className="px-4 py-3 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {!isSelected && (
                              <button
                                type="button"
                                onClick={() => onSelectGroup(group.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-[var(--brand-accent-soft)] hover:bg-orange-200 border border-orange-200 text-[var(--brand-accent-ink)] text-xs font-semibold transition-colors"
                              >
                                切換檢視
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                openModal({
                                  type: "rename",
                                  summary: item,
                                  nameInput: group.group_name,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--surface-muted)] hover:bg-[var(--border-default)] border border-[var(--border-strong)] text-[var(--ink-primary)] text-[11px] font-semibold transition"
                              title="編輯組別名稱"
                            >
                              <Pencil className="w-3 h-3" />
                              改名
                            </button>

                            {group.status === "draft" && (
                              <button
                                type="button"
                                onClick={() =>
                                  openModal({ type: "activate", summary: item })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/30 text-emerald-800 text-[11px] font-semibold transition"
                                title="開放此組別評分"
                              >
                                <PlayCircle className="w-3 h-3" />
                                開放評分
                              </button>
                            )}

                            {group.status === "active" && (
                              <button
                                type="button"
                                onClick={() =>
                                  openModal({ type: "revert", summary: item })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/40 text-amber-800 text-[11px] font-semibold transition"
                                title="取消開放評分並退回準備中"
                              >
                                <RotateCcw className="w-3 h-3" />
                                取消開放評分（退回準備中）
                              </button>
                            )}

                            {group.status === "settled" && (
                              <button
                                type="button"
                                onClick={() =>
                                  openModal({ type: "unlock", summary: item })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--brand-accent-soft)] hover:bg-orange-200 border border-orange-200 text-[var(--brand-accent-ink)] text-xs font-semibold transition-colors"
                                title="解除結算狀態並恢復評分"
                              >
                                <Unlock className="w-3 h-3" />
                                解除結算（恢復評分）
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                openModal({ type: "reset", summary: item })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/30 text-amber-800 text-[11px] font-semibold transition"
                              title="保留名單與標準，清空所有評分紀錄"
                            >
                              <RotateCcw className="w-3 h-3" />
                              清空評分紀錄
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                openModal({ type: "delete", summary: item })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/30 text-rose-800 text-[11px] font-semibold transition"
                              title="永久刪除整個組別與所有關聯紀錄"
                            >
                              <Trash2 className="w-3 h-3" />
                              刪除組別
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 二次確認防呆視窗 */}
      {pendingAction?.type === "delete" && (
        <AdminConfirmModal
          open
          variant="danger"
          title="確認刪除整個組別"
          confirmLabel="確認永久刪除組別"
          busy={actionBusy}
          error={actionError}
          description={
            <>
              確定要永久刪除組別{" "}
              <strong className="text-[var(--ink-primary)]">
                「{pendingAction.summary.group.group_name}」
              </strong>{" "}
              嗎？
            </>
          }
          warningText={`此操作將依序清除該組別的所有結算榜單、評分明細、已鎖定評分（${pendingAction.summary.submittedScoreCount} 筆）、評審席次（${pendingAction.summary.judgeSeatCount} 位）、參賽隊伍（${pendingAction.summary.participantCount} 隊）與評分項目標準，最後刪除組別本身，刪除後無法復原。`}
          onCancel={() => !actionBusy && setPendingAction(null)}
          onConfirm={handleConfirmAction}
        />
      )}

      {pendingAction?.type === "reset" && (
        <AdminConfirmModal
          open
          variant="warning"
          title="確認清空測試評分紀錄"
          confirmLabel="確認清空評分並重設為進行中"
          busy={actionBusy}
          error={actionError}
          description={
            <>
              確定要清空組別{" "}
              <strong className="text-[var(--ink-primary)]">
                「{pendingAction.summary.group.group_name}」
              </strong>{" "}
              的所有評分紀錄嗎？
            </>
          }
          warningText="系統將保留所有參賽隊伍名單與統一評分標準，並刪除所有評分提交紀錄、重設所有評審進度為「未送出」、清空各隊伍行政加減分（[]）與超時標記（false）、移除舊結算榜單，並將組別狀態重設為「進行中」。"
          onCancel={() => !actionBusy && setPendingAction(null)}
          onConfirm={handleConfirmAction}
        />
      )}

      {pendingAction?.type === "unlock" && (
        <AdminConfirmModal
          open
          variant="primary"
          title="確認解除結算（恢復評分）"
          confirmLabel="確認解除結算"
          busy={actionBusy}
          error={actionError}
          description={
            <>
              確定要解除組別{" "}
              <strong className="text-[var(--ink-primary)]">
                「{pendingAction.summary.group.group_name}」
              </strong>{" "}
              的結算鎖定嗎？
            </>
          }
          warningText="解除結算後，組別狀態將恢復為「進行中」，並清除已產生的結算榜單快照以便修正名單、行政加減分或退回評審重評；修正完成後可再次執行結算。"
          onCancel={() => !actionBusy && setPendingAction(null)}
          onConfirm={handleConfirmAction}
        />
      )}

      {pendingAction?.type === "activate" && (
        <AdminConfirmModal
          open
          variant="primary"
          title="確認開放組別評分"
          confirmLabel="確認開放評分"
          busy={actionBusy}
          error={actionError}
          description={
            <>
              確定要將組別{" "}
              <strong className="text-[var(--ink-primary)]">
                「{pendingAction.summary.group.group_name}」
              </strong>{" "}
              切換為「開放評分中」嗎？
            </>
          }
          warningText="開放後，評審端將可進入該組別進行正式評分；評分項目與權重將在開放期間自動鎖定。"
          onCancel={() => !actionBusy && setPendingAction(null)}
          onConfirm={handleConfirmAction}
        />
      )}

      {pendingAction?.type === "revert" && (
        <AdminConfirmModal
          open
          variant="warning"
          title="取消開放評分（退回準備中）"
          confirmLabel="確認退回準備中"
          busy={actionBusy}
          error={actionError}
          description={
            pendingAction.summary.submittedScoreCount > 0 ? (
              <>
                組別{" "}
                <strong className="text-[var(--ink-primary)]">
                  「{pendingAction.summary.group.group_name}」
                </strong>{" "}
                目前已有{" "}
                <strong className="text-amber-700">
                  {pendingAction.summary.submittedJudgeCount} 位評審
                </strong>
                送出評分（共 {pendingAction.summary.submittedScoreCount} 筆）！
              </>
            ) : (
              <>
                確定要取消組別{" "}
                <strong className="text-[var(--ink-primary)]">
                  「{pendingAction.summary.group.group_name}」
                </strong>{" "}
                的開放評分並退回「準備中」嗎？
              </>
            )
          }
          warningText={
            pendingAction.summary.submittedScoreCount > 0
              ? "退回「準備中」將暫時關閉評審端入口，但已送出的評分紀錄會安全保留（若需歸零請使用「清空評分紀錄」）。確定要退回嗎？"
              : "退回後評審端將暫時無法評分，您可重新調整評分項目與權重、參賽名單及評審席次。"
          }
          onCancel={() => !actionBusy && setPendingAction(null)}
          onConfirm={handleConfirmAction}
        />
      )}

      {pendingAction?.type === "rename" && (
        <AdminConfirmModal
          open
          variant="primary"
          title="編輯組別名稱"
          confirmLabel="確認儲存新名稱"
          busy={actionBusy}
          error={actionError}
          description={
            <>
              請輸入組別{" "}
              <strong className="text-[var(--ink-primary)]">
                「{pendingAction.summary.group.group_name}」
              </strong>{" "}
              的新名稱並確認儲存：
            </>
          }
          inputLabel="新組別名稱"
          inputValue={pendingAction.nameInput}
          inputPlaceholder="請輸入組別名稱"
          onInputChange={(val) =>
            setPendingAction((prev) =>
              prev && prev.type === "rename" ? { ...prev, nameInput: val } : prev
            )
          }
          onCancel={() => !actionBusy && setPendingAction(null)}
          onConfirm={handleConfirmAction}
        />
      )}
    </section>
  );
}
