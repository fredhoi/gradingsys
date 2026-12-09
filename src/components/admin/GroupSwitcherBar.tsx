"use client";

import React from "react";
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
} from "lucide-react";
import type { CompetitionGroupRow, GroupStatus } from "@/types/database";
import type { AdminSession, RealtimeStatus } from "./supabaseAdminClient";

interface GroupSwitcherBarProps {
  session: AdminSession;
  groups: CompetitionGroupRow[];
  selectedGroupId: string | null;
  selectedGroup: CompetitionGroupRow | null;
  realtimeStatus: RealtimeStatus;
  statusUpdating: boolean;
  onSelectGroup: (groupId: string) => void;
  onOpenCsvImport: () => void;
  onActivateGroup: () => void;
  onLogout: () => void;
}

const STATUS_META: Record<
  GroupStatus,
  { label: string; badgeClass: string; icon: React.ReactNode }
> = {
  draft: {
    label: "準備中 (Draft)",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    icon: <Clock className="w-3.5 h-3.5" />,
  },
  active: {
    label: "開放評分中 (Active)",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    icon: <PlayCircle className="w-3.5 h-3.5" />,
  },
  settled: {
    label: "已結算鎖定 (Settled)",
    badgeClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
    icon: <Lock className="w-3.5 h-3.5" />,
  },
};

export function GroupSwitcherBar({
  session,
  groups,
  selectedGroupId,
  selectedGroup,
  realtimeStatus,
  statusUpdating,
  onSelectGroup,
  onOpenCsvImport,
  onActivateGroup,
  onLogout,
}: GroupSwitcherBarProps) {
  const statusMeta = selectedGroup ? STATUS_META[selectedGroup.status] : null;

  return (
    <header className="bg-slate-900/95 border-b border-slate-800 sticky top-0 z-40 backdrop-blur">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center text-white font-bold text-sm shadow">
              GS
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold text-white leading-tight">
                多組別才藝比賽實時評分系統
              </h1>
              <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                <span>管理員：{session.email}</span>
                <span>•</span>
                {realtimeStatus === "connected" && (
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <Wifi className="w-3 h-3" /> Supabase 即時連線中
                  </span>
                )}
                {realtimeStatus === "connecting" && (
                  <span className="inline-flex items-center gap-1 text-amber-400">
                    <Wifi className="w-3 h-3 animate-pulse" /> 即時連線建立中...
                  </span>
                )}
                {realtimeStatus === "disconnected" && (
                  <span className="inline-flex items-center gap-1 text-rose-400">
                    <WifiOff className="w-3 h-3" /> 即時連線中斷（可手動重新整理）
                  </span>
                )}
                {realtimeStatus === "demo" && (
                  <span className="inline-flex items-center gap-1 text-sky-400">
                    <Database className="w-3 h-3" /> 本機即時演示模式
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            登出
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* 組別切換器 */}
          <div className="flex items-center gap-2 bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5">
            <Layers className="w-4 h-4 text-indigo-400 shrink-0" />
            <label htmlFor="group-switcher" className="text-xs text-slate-400 shrink-0">
              組別切換：
            </label>
            <select
              id="group-switcher"
              value={selectedGroupId ?? ""}
              onChange={(e) => onSelectGroup(e.target.value)}
              className="bg-transparent text-sm font-semibold text-white focus:outline-none pr-2 max-w-[220px] sm:max-w-[280px]"
            >
              {groups.length === 0 ? (
                <option value="" className="bg-slate-900">
                  尚無比賽組別
                </option>
              ) : (
                groups.map((g) => (
                  <option key={g.id} value={g.id} className="bg-slate-900 text-white">
                    {g.group_name} ({STATUS_META[g.status].label.split(" ")[0]})
                  </option>
                ))
              )}
            </select>
          </div>

          {statusMeta && (
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold ${statusMeta.badgeClass}`}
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold transition shadow"
            >
              <CheckCircle2 className="w-4 h-4" />
              {statusUpdating ? "切換中..." : "開放此組別評分"}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCsvImport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition shadow"
          >
            <FolderPlus className="w-4 h-4" />
            匯入新組別 (CSV)
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            登出
          </button>
        </div>
      </div>
    </header>
  );
}
