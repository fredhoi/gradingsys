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
  { label: string; badgeClass: string; icon: React.ReactNode }
> = {
  draft: {
    label: "準備中",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
    icon: <Clock className="w-3.5 h-3.5" />,
  },
  active: {
    label: "開放評分中",
    badgeClass: "bg-orange-100 text-orange-700 border-orange-200",
    icon: <PlayCircle className="w-3.5 h-3.5" />,
  },
  settled: {
    label: "已結算鎖定",
    badgeClass: "bg-emerald-100 text-emerald-700 border-emerald-200",
    icon: <Lock className="w-3.5 h-3.5" />,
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
    <header className="bg-[#EFEAE6]/95 border-b border-[#E2D9D0] sticky top-0 z-30 backdrop-blur">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {onOpenMobileMenu && (
              <button
                type="button"
                onClick={onOpenMobileMenu}
                aria-label="開啟導覽選單"
                className="lg:hidden p-2 rounded-full bg-white border border-[#E7DFD8] text-[#1A1A1A] hover:bg-[#FAF7F5] shadow-xs cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
            )}
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#1A1A1A] tracking-tight leading-tight">
                比賽管理儀表板
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B6560] mt-0.5">
                <span className="font-medium text-[#1A1A1A]">{session.email}</span>
                <span>•</span>
                {realtimeStatus === "connected" && (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                    <Wifi className="w-3 h-3" /> Supabase 即時連線中
                  </span>
                )}
                {realtimeStatus === "connecting" && (
                  <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                    <Wifi className="w-3 h-3 animate-pulse" /> 即時連線建立中...
                  </span>
                )}
                {realtimeStatus === "disconnected" && (
                  <span className="inline-flex items-center gap-1 text-rose-600 font-medium">
                    <WifiOff className="w-3 h-3" /> 即時連線中斷（可手動重新整理）
                  </span>
                )}
                {realtimeStatus === "demo" && (
                  <span className="inline-flex items-center gap-1 text-sky-700 font-medium">
                    <Database className="w-3 h-3" /> 本機即時演示模式
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#E7DFD8] hover:bg-[#FAF7F5] text-[#1A1A1A] text-xs font-medium transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            登出
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* 組別切換器（Promage 白色膠囊風格） */}
          <div className="flex items-center gap-2 bg-white border border-[#E7DFD8] rounded-full px-3.5 py-1.5 shadow-xs">
            <Layers className="w-4 h-4 text-[#E85D2A] shrink-0" />
            <label htmlFor="group-switcher" className="text-xs text-[#6B6560] shrink-0">
              組別：
            </label>
            <select
              id="group-switcher"
              value={selectedGroupId ?? ""}
              onChange={(e) => onSelectGroup(e.target.value)}
              className="bg-transparent text-sm font-semibold text-[#1A1A1A] focus:outline-none pr-2 max-w-[200px] sm:max-w-[260px] cursor-pointer"
            >
              {groups.length === 0 ? (
                <option value="" className="bg-white text-[#1A1A1A]">
                  尚無比賽組別
                </option>
              ) : (
                groups.map((g, idx) => (
                  <option key={g.id} value={g.id} className="bg-white text-[#1A1A1A]">
                    第 {idx + 1} 組 · {g.group_name} ({STATUS_META[g.status].label})
                  </option>
                ))
              )}
            </select>
          </div>

          {statusMeta && (
            <span
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-semibold ${statusMeta.badgeClass}`}
            >
              {statusMeta.icon}
              {statusMeta.label}
            </span>
          )}

          {selectedGroup?.status === "draft" && (
            <button
              type="button"
              disabled={statusUpdating}
              onClick={onActivateGroup}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold transition shadow-xs cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {statusUpdating ? "切換中..." : "開放此組別評分"}
            </button>
          )}

          {selectedGroup?.status === "active" && (
            <button
              type="button"
              disabled={statusUpdating || reverting}
              onClick={() => {
                setRevertError(null);
                setConfirmRevertOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-amber-100 hover:bg-amber-200 border border-amber-300 disabled:opacity-50 text-amber-900 text-xs font-semibold transition cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              取消開放評分（退回準備中）
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCsvImport}
            className="lg:hidden inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#E85D2A] hover:bg-[#D14D1D] text-white text-xs font-semibold transition shadow-xs cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            匯入新組別 (CSV)
          </button>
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
                <strong className="text-[#1A1A1A]">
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
                <strong className="text-[#1A1A1A]">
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
