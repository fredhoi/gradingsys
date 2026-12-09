"use client";

import React, { useState } from "react";
import { Award, Plus, X, AlertTriangle, Clock } from "lucide-react";
import type {
  AdminBonusItem,
  GroupStatus,
  ParticipantRow,
} from "@/types/database";

interface ParticipantBonusPanelProps {
  groupStatus: GroupStatus;
  participants: ParticipantRow[];
  onUpdateBonuses: (
    participantId: string,
    bonuses: AdminBonusItem[]
  ) => Promise<void>;
  onToggleOvertime: (
    participantId: string,
    isOvertime: boolean
  ) => Promise<void>;
}

const PRESET_BONUSES: Array<{ name: string; points: number }> = [
  { name: "班級參與度", points: 3 },
  { name: "環保加分", points: 2 },
  { name: "團隊秩序", points: 2 },
];

function createBonusId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `bonus-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function ParticipantBonusPanel({
  groupStatus,
  participants,
  onUpdateBonuses,
  onToggleOvertime,
}: ParticipantBonusPanelProps) {
  const isSettled = groupStatus === "settled";
  const [draftInputs, setDraftInputs] = useState<
    Record<string, { name: string; points: string }>
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const getDraft = (participantId: string) =>
    draftInputs[participantId] ?? { name: "", points: "2" };

  const setDraft = (
    participantId: string,
    patch: Partial<{ name: string; points: string }>
  ) => {
    setDraftInputs((prev) => ({
      ...prev,
      [participantId]: { ...getDraft(participantId), ...patch },
    }));
  };

  const handleAddBonus = async (
    participant: ParticipantRow,
    name: string,
    points: number
  ) => {
    const trimmed = name.trim();
    if (!trimmed) {
      setErrorMsg("請輸入加分項目名稱。");
      return;
    }
    if (!Number.isFinite(points) || points === 0) {
      setErrorMsg("請輸入有效的非零加分分數。");
      return;
    }

    setErrorMsg(null);
    setSavingId(participant.id);
    try {
      const nextBonuses: AdminBonusItem[] = [
        ...(participant.admin_bonuses ?? []),
        { id: createBonusId(), name: trimmed, points },
      ];
      await onUpdateBonuses(participant.id, nextBonuses);
      setDraft(participant.id, { name: "", points: "2" });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "新增行政加分失敗。");
    } finally {
      setSavingId(null);
    }
  };

  const handleRemoveBonus = async (
    participant: ParticipantRow,
    bonusId: string
  ) => {
    setErrorMsg(null);
    setSavingId(participant.id);
    try {
      const nextBonuses = (participant.admin_bonuses ?? []).filter(
        (b) => b.id !== bonusId
      );
      await onUpdateBonuses(participant.id, nextBonuses);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "移除行政加分失敗。");
    } finally {
      setSavingId(null);
    }
  };

  const handleOvertimeChange = async (
    participant: ParticipantRow,
    nextVal: boolean
  ) => {
    setErrorMsg(null);
    setSavingId(participant.id);
    try {
      await onToggleOvertime(participant.id, nextVal);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "更新超時狀態失敗。");
    } finally {
      setSavingId(null);
    }
  };

  return (
    <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Award className="w-5 h-5 text-amber-400" />
          <div>
            <h2 className="text-base font-bold text-white">
              行政加減分與超時懲罰管理（獨立加減，不影響評審權重與單項獎）
            </h2>
            <p className="text-xs text-slate-400">
              最終總分 = 評審去極值均分 + 行政加分合計 - 超時懲罰（-5 分）
            </p>
          </div>
        </div>
        {isSettled && (
          <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-400 text-xs font-semibold">
            組別已結算鎖定
          </span>
        )}
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {participants.length === 0 ? (
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400">
          尚無參賽隊伍資料。
        </div>
      ) : (
        <div className="space-y-3">
          {participants.map((p) => {
            const bonuses = p.admin_bonuses ?? [];
            const bonusSum = bonuses.reduce((acc, b) => acc + Number(b.points), 0);
            const overtimePenalty = p.is_overtime ? 5 : 0;
            const netAdjustment = bonusSum - overtimePenalty;
            const draft = getDraft(p.id);
            const busy = savingId === p.id;

            return (
              <div
                key={p.id}
                className={`p-4 rounded-xl border transition ${
                  p.is_overtime
                    ? "bg-rose-950/20 border-rose-500/40"
                    : "bg-slate-950 border-slate-800"
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  {/* 參賽者資訊與即時小計 */}
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-sm text-indigo-300">
                        {p.participant_code}
                      </span>
                      <span className="font-semibold text-sm text-white">
                        {p.name_or_class}
                      </span>
                      <span className="text-xs text-slate-400">
                        （{p.performance_item}）
                      </span>
                      {bonusSum !== 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono text-[11px] font-bold">
                          行政 {bonusSum >= 0 ? `+${bonusSum}` : bonusSum} 分
                        </span>
                      )}
                      {p.is_overtime && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/40 text-rose-300 font-mono text-[11px] font-bold">
                          <Clock className="w-3 h-3" />
                          超時 -5 分
                        </span>
                      )}
                      {(bonusSum !== 0 || p.is_overtime) && (
                        <span className="text-[11px] font-mono text-slate-400">
                          淨調整：{netAdjustment >= 0 ? `+${netAdjustment}` : netAdjustment}
                        </span>
                      )}
                    </div>

                    {/* 已加分標籤列表 */}
                    {bonuses.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {bonuses.map((b) => (
                          <span
                            key={b.id}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs"
                          >
                            <span>
                              {b.name}{" "}
                              <strong className="font-mono">
                                {b.points >= 0 ? `+${b.points}` : b.points}
                              </strong>
                            </span>
                            {!isSettled && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleRemoveBonus(p, b.id)}
                                className="text-emerald-400 hover:text-rose-300 transition"
                                title="移除此加分項目"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 超時懲罰開關 */}
                  <label
                    className={`inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl border text-xs font-bold shrink-0 select-none transition ${
                      p.is_overtime
                        ? "bg-rose-600/25 border-rose-500 text-rose-200"
                        : "bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500"
                    } ${isSettled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(p.is_overtime)}
                      disabled={isSettled || busy}
                      onChange={(e) => handleOvertimeChange(p, e.target.checked)}
                      className="w-4 h-4 rounded accent-rose-500"
                    />
                    <span>超時懲罰（-5 分）</span>
                  </label>
                </div>

                {/* 快速加分按鈕與自訂輸入區 */}
                {!isSettled && (
                  <div className="mt-3 pt-3 border-t border-slate-800/80 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold text-slate-400">
                      快速加分：
                    </span>
                    {PRESET_BONUSES.map((preset) => (
                      <button
                        key={preset.name}
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          handleAddBonus(p, preset.name, preset.points)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-emerald-600/30 hover:border-emerald-500/40 border border-slate-700 text-slate-200 text-[11px] font-medium transition disabled:opacity-50"
                      >
                        <Plus className="w-3 h-3 text-emerald-400" />
                        {preset.name} +{preset.points}
                      </button>
                    ))}

                    <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                      <input
                        type="text"
                        value={draft.name}
                        disabled={busy}
                        onChange={(e) =>
                          setDraft(p.id, { name: e.target.value })
                        }
                        placeholder="自訂加分名稱"
                        className="w-32 px-2.5 py-1 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <input
                        type="number"
                        step="0.5"
                        value={draft.points}
                        disabled={busy}
                        onChange={(e) =>
                          setDraft(p.id, { points: e.target.value })
                        }
                        placeholder="+分數"
                        className="w-20 px-2.5 py-1 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          handleAddBonus(
                            p,
                            draft.name,
                            Number(draft.points)
                          )
                        }
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        新增
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
