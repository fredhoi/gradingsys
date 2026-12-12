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
  Wifi,
  WifiOff,
  Database,
  RotateCcw,
  Menu,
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
  onOpenMobileMenu?: () => void;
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
    label: "已結算鎖定",
    variant: "settled",
    icon: <Lock className="w-3.5 h-3.5" aria-hidden="true" />,
  },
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
  onOpenMobileMenu,
}: GroupSwitcherBarProps) {
  const statusMeta = selectedGroup ? STATUS_META[selectedGroup.status] : null;
  const [confirmRevertOpen, setConfirmRevertOpen] = useState(false);
  const [reverting, setReverting] = useState(false);
  const [revertError, setRevertError] = useState<string | null>(null);

  return (
    <header className="bg-[var(--surface-canvas)]/92 border-b border-[var(--border-default)] sticky top-0 z-30 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {onOpenMobileMenu && (
              <button
                type="button"
                onClick={onOpenMobileMenu}
                aria-label="開啟導覽選單"
                className="lg:hidden w-11 h-11 rounded-full bg-[var(--surface-elevated)] border border-[var(--border-default)] text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] shadow-2xs flex items-center justify-center shrink-0 transition-colors"
              >
                <Menu className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-extrabold text-[var(--ink-primary)] tracking-tight leading-tight truncate">
                比賽管理儀表板
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)] mt-0.5">
                <span className="font-semibold text-[var(--ink-primary)]">
                  {session.email}
                </span>
                <span aria-hidden="true">•</span>
                {realtimeStatus === "connected" && (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                    <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
                    Supabase 即時連線中
                  </span>
                )}
                {realtimeStatus === "connecting" && (
                  <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                    <Wifi className="w-3.5 h-3.5 animate-pulse" aria-hidden="true" />
                    即時連線建立中...
                  </span>
                )}
                {realtimeStatus === "disconnected" && (
                  <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                    <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                    即時連線中斷（可手動重新整理）
                  </span>
                )}
                {realtimeStatus === "demo" && (
                  <span className="inline-flex items-center gap-1 text-sky-700 font-semibold">
                    <Database className="w-3.5 h-3.5" aria-hidden="true" />
                    本機即時演示模式
                  </span>
                )}
              </div>
            </div>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            pill
            onClick={onLogout}
            className="lg:hidden shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>登出</span>
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Group Switcher Pill */}
          <div className="flex items-center gap-2 min-h-[40px] bg-[var(--surface-elevated)] border border-[var(--border-default)] rounded-full px-3.5 py-1.5 shadow-2xs">
            <Layers
              className="w-4 h-4 text-[var(--brand-accent)] shrink-0"
              aria-hidden="true"
            />
            <label
              htmlFor="group-switcher"
              className="text-xs font-medium text-[var(--ink-muted)] shrink-0"
            >
              組別：
            </label>
            <select
              id="group-switcher"
              value={selectedGroupId ?? ""}
              onChange={(e) => onSelectGroup(e.target.value)}
              className="bg-transparent text-sm font-bold text-[var(--ink-primary)] focus:outline-none pr-2 max-w-[200px] sm:max-w-[260px]"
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
                    第 {idx + 1} 組 · {g.group_name} ({STATUS_META[g.status].label})
                  </option>
                ))
              )}
            </select>
          </div>

          {statusMeta && (
            <Badge variant={statusMeta.variant} className="py-1.5 px-3">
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
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{statusUpdating ? "切換中..." : "開放此組別評分"}</span>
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
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>取消開放評分（退回準備中）</span>
            </Button>
          )}

          <Button
            type="button"
            variant="primary"
            size="sm"
            pill
            onClick={onOpenCsvImport}
            className="lg:hidden"
          >
            <FolderPlus className="w-4 h-4" aria-hidden="true" />
            <span>匯入新組別 (CSV)</span>
          </Button>
        </div>
      </div>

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
              ? `退回「準備中」將暫時關閉評審端入口，但已送出的評分紀錄會安全保留（若需歸零請使用「清空評分紀錄」）。確定要退回嗎？`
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
    </header>
  );
}
