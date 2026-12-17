"use client";

import React, { useState } from "react";
import {
  FolderPlus,
  Layers,
  PlayCircle,
  Lock,
  Clock,
  CheckCircle2,
  LogOut,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import type { CompetitionGroupRow, GroupStatus } from "@/types/database";
import type { AdminSession, RealtimeStatus } from "./supabaseAdminClient";
import { AdminConfirmModal } from "./AdminConfirmModal";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

interface GroupSwitcherBarProps {
  session: AdminSession;
  groups: CompetitionGroupRow[];
  selectedGroupId: string | null;
  selectedGroup: CompetitionGroupRow | null;
  submittedJudgeCount: number;
  submittedScoreCount: number;
  realtimeStatus: RealtimeStatus;
  statusUpdating: boolean;
  onSelectGroup: (groupId: string) => void;
  onOpenCsvImport: () => void;
  onActivateGroup: () => void;
  onRevertToDraft: () => Promise<void>;
  onLogout: () => void;
}

const STATUS_META: Record<
  GroupStatus,
  { label: string; variant: BadgeVariant; icon: React.ReactNode }
> = {
  draft: {
    label: "準備中",
    variant: "draft",
    icon: <Clock className="w-3.5 h-3.5" aria-hidden="true" />,
  },
  active: {
    label: "開放評分中",
    variant: "active",
    icon: <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />,
  },
  settled: {
    label: "已結算",
    variant: "settled",
    icon: <Lock className="w-3.5 h-3.5" aria-hidden="true" />,
  },
};

const REALTIME_DOT: Record<
  RealtimeStatus,
  { dotClass: string; label: string }
> = {
  connected: { dotClass: "bg-emerald-500", label: "即時連線中" },
  connecting: { dotClass: "bg-amber-500 animate-pulse", label: "連線中" },
  disconnected: { dotClass: "bg-rose-500", label: "連線中斷" },
  demo: { dotClass: "bg-sky-500", label: "演示模式" },
};

export function GroupSwitcherBar({
  session,
  groups,
  selectedGroupId,
  selectedGroup,
  submittedJudgeCount,
  submittedScoreCount,
  realtimeStatus,
  statusUpdating,
  onSelectGroup,
  onOpenCsvImport,
  onActivateGroup,
  onRevertToDraft,
  onLogout,
}: GroupSwitcherBarProps) {
  const statusMeta = selectedGroup ? STATUS_META[selectedGroup.status] : null;
  const rtMeta = REALTIME_DOT[realtimeStatus];
  const [confirmRevertOpen, setConfirmRevertOpen] = useState(false);
  const [reverting, setReverting] = useState(false);
  const [revertError, setRevertError] = useState<string | null>(null);

  return (
    <>
      <header className="bg-[var(--surface-elevated)]/92 border-b border-[var(--border-default)] sticky top-0 z-30 backdrop-blur-md">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Brand + Compact Status */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[var(--surface-inverse)] text-[var(--brand-accent)] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-base font-extrabold text-[var(--ink-primary)] tracking-tight truncate">
                評分管理後台
              </h1>
              <span
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-muted)]"
                title={`${session.email} · ${rtMeta.label}`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${rtMeta.dotClass}`}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">{rtMeta.label}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Group Switcher + Primary Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 min-h-[38px] bg-[var(--surface-subtle)] border border-[var(--border-default)] rounded-full px-3 py-1">
            <Layers
              className="w-3.5 h-3.5 text-[var(--brand-accent)] shrink-0"
              aria-hidden="true"
            />
            <label htmlFor="group-switcher" className="sr-only">
              切換比賽組別
            </label>
            <select
              id="group-switcher"
              value={selectedGroupId ?? ""}
              onChange={(e) => onSelectGroup(e.target.value)}
              className="bg-transparent text-xs sm:text-sm font-bold text-[var(--ink-primary)] focus:outline-none pr-1 max-w-[180px] sm:max-w-[240px]"
            >
              {groups.length === 0 ? (
                <option value="" className="bg-white text-[var(--ink-primary)]">
                  尚無比賽組別
                </option>
              ) : (
                groups.map((g, idx) => (
                  <option
                    key={g.id}
                    value={g.id}
                    className="bg-white text-[var(--ink-primary)]"
                  >
                    第 {idx + 1} 組 · {g.group_name}
                  </option>
                ))
              )}
            </select>
          </div>

          {statusMeta && (
            <Badge variant={statusMeta.variant} className="py-1.5 px-2.5">
              {statusMeta.icon}
              <span>{statusMeta.label}</span>
            </Badge>
          )}

          {selectedGroup?.status === "draft" && (
            <Button
              type="button"
              variant="success"
              size="sm"
              pill
              loading={statusUpdating}
              onClick={onActivateGroup}
            >
              {!statusUpdating && (
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{statusUpdating ? "切換中..." : "開放評分"}</span>
            </Button>
          )}

          {selectedGroup?.status === "active" && (
            <Button
              type="button"
              variant="warning"
              size="sm"
              pill
              disabled={statusUpdating || reverting}
              onClick={() => {
                setRevertError(null);
                setConfirmRevertOpen(true);
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>退回準備中</span>
            </Button>
          )}

          <Button
            type="button"
            variant="primary"
            size="sm"
            pill
            onClick={onOpenCsvImport}
          >
            <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>匯入 CSV</span>
          </Button>

          <button
            type="button"
            onClick={onLogout}
            aria-label="登出管理端"
            title="登出管理端"
            className="w-9 h-9 rounded-full bg-[var(--surface-subtle)] hover:bg-[var(--surface-muted)] border border-[var(--border-default)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] flex items-center justify-center transition-colors"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      </header>

      {confirmRevertOpen && selectedGroup && (
        <AdminConfirmModal
          open
          variant="warning"
          title="取消開放評分（退回準備中）"
          confirmLabel="確認退回準備中"
          busy={reverting}
          error={revertError}
          description={
            submittedScoreCount > 0 ? (
              <>
                組別{" "}
                <strong className="text-[var(--ink-primary)]">
                  「{selectedGroup.group_name}」
                </strong>{" "}
                目前已有{" "}
                <strong className="text-amber-700">
                  {submittedJudgeCount} 位評審
                </strong>
                送出評分（共 {submittedScoreCount} 筆）！
              </>
            ) : (
              <>
                確定要取消組別{" "}
                <strong className="text-[var(--ink-primary)]">
                  「{selectedGroup.group_name}」
                </strong>{" "}
                的開放評分狀態並退回「準備中」嗎？
              </>
            )
          }
          warningText={
            submittedScoreCount > 0
              ? "退回「準備中」將暫時關閉評審端入口，但已送出的評分紀錄會安全保留（若需歸零請使用「清空評分紀錄」）。確定要退回嗎？"
              : "退回後評審端將暫時無法評分，您可重新調整評分項目與權重、參賽名單及評審席次。"
          }
          onCancel={() => !reverting && setConfirmRevertOpen(false)}
          onConfirm={async () => {
            setReverting(true);
            setRevertError(null);
            try {
              await onRevertToDraft();
              setConfirmRevertOpen(false);
            } catch (err) {
              setRevertError(
                err instanceof Error ? err.message : "退回準備中失敗。"
              );
            } finally {
              setReverting(false);
            }
          }}
        />
      )}
    </>
  );
}
