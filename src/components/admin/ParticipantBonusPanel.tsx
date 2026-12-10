"use client";

import React, { useRef, useState } from "react";
import {
  Award,
  Plus,
  X,
  AlertTriangle,
  Clock,
  BookmarkPlus,
  Trash2,
} from "lucide-react";
import type {
  AdminBonusItem,
  GroupStatus,
  ParticipantRow,
} from "@/types/database";
import { AdminConfirmModal } from "./AdminConfirmModal";

interface ParticipantBonusPanelProps {
  groupStatus: GroupStatus;
  participants: ParticipantRow[];
  bonusPresets: string[];
  onUpdateBonusPresets: (presets: string[]) => Promise<void>;
  onUpdateBonuses: (
    participantId: string,
    bonuses: AdminBonusItem[]
  ) => Promise<void>;
  onToggleOvertime: (
    participantId: string,
    isOvertime: boolean
  ) => Promise<void>;
  onDeleteParticipant?: (participantId: string) => Promise<void>;
}

function createBonusId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `bonus-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function ParticipantBonusPanel({
  groupStatus,
  participants,
  bonusPresets,
  onUpdateBonusPresets,
  onUpdateBonuses,
  onToggleOvertime,
  onDeleteParticipant,
}: ParticipantBonusPanelProps) {
  const isSettled = groupStatus === "settled";

  const [presetName, setPresetName] = useState("");
  const [savingPreset, setSavingPreset] = useState(false);

  const [draftInputs, setDraftInputs] = useState<
    Record<string, { name: string; points: string }>
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [pendingDeleteParticipant, setPendingDeleteParticipant] =
    useState<ParticipantRow | null>(null);
  const [deletingParticipant, setDeletingParticipant] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const pointsInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const getDraft = (participantId: string) =>
    draftInputs[participantId] ?? { name: "", points: "" };

  const setDraft = (
    participantId: string,
    patch: Partial<{ name: string; points: string }>
  ) => {
    setDraftInputs((prev) => ({
      ...prev,
      [participantId]: { ...getDraft(participantId), ...patch },
    }));
  };

  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = presetName.trim();
    if (!trimmed) {
      setErrorMsg("請輸入要保存的加分項目名稱。");
      return;
    }
    if (bonusPresets.includes(trimmed)) {
      setErrorMsg(`「${trimmed}」已存在於已保存的項目名稱列表中。`);
      return;
    }

    setErrorMsg(null);
    setSavingPreset(true);
    try {
      await onUpdateBonusPresets([...bonusPresets, trimmed]);
      setPresetName("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "保存加分項目名稱失敗。");
    } finally {
      setSavingPreset(false);
    }
  };

  const handleDeletePreset = async (targetName: string) => {
    setErrorMsg(null);
    setSavingPreset(true);
    try {
      await onUpdateBonusPresets(
        bonusPresets.filter((item) => item !== targetName)
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "移除項目名稱失敗。");
    } finally {
      setSavingPreset(false);
    }
  };

  const handleSelectPresetForParticipant = (
    participantId: string,
    name: string
  ) => {
    setDraft(participantId, { name });
    setTimeout(() => {
      const input = pointsInputRefs.current[participantId];
      if (input) {
        input.focus();
        input.select();
      }
    }, 0);
  };

  const handleAddBonus = async (
    participant: ParticipantRow,
    name: string,
    rawPoints: string
  ) => {
    const trimmed = name.trim();
    const points = Number(rawPoints);
    if (!trimmed) {
      setErrorMsg("請先點選或輸入加分項目名稱。");
      return;
    }
    if (!rawPoints.trim() || !Number.isFinite(points) || points === 0) {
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
      setDraft(participant.id, { name: "", points: "" });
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
    <section className="bg-white border border-[#E7DFD8] rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Award className="w-5 h-5 text-amber-400" />
          <div>
            <h2 className="text-base font-bold text-[#1A1A1A]">
              行政加減分與超時懲罰管理（獨立加減，不影響評審權重與單項獎）
            </h2>
            <p className="text-xs text-[#6B6560]">
              最終總分 = 評審去極值均分 + 行政加分合計 - 超時懲罰（-5 分）
            </p>
          </div>
        </div>
        {isSettled && (
          <span className="px-2.5 py-1 rounded-lg bg-[#EFEAE6] text-[#6B6560] text-xs font-semibold">
            組別已結算鎖定
          </span>
        )}
      </div>

      {/* 加分項目名稱模板管理區（僅保存名稱，不綁定固定分數） */}
      <div className="p-4 rounded-xl bg-[#FAF7F5] border border-[#E7DFD8] space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-amber-700">
          <BookmarkPlus className="w-4 h-4" />
          <span>加分項目名稱管理（僅保存名稱，套用至各隊伍時再彈性輸入分數）</span>
        </div>

        {!isSettled && (
          <form onSubmit={handleSavePreset} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={presetName}
              disabled={savingPreset}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="加分項目名稱（如：舞台創意、準時報到）"
              className="flex-1 min-w-[220px] px-3 py-1.5 bg-white border border-[#DDD3CA] rounded-lg text-xs text-[#1A1A1A] placeholder:text-[#8C847D] focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <button
              type="submit"
              disabled={savingPreset}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold transition"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              {savingPreset ? "保存中..." : "保存名稱"}
            </button>
          </form>
        )}

        {bonusPresets.length === 0 ? (
          <p className="text-[11px] text-[#8C847D]">
            尚未保存任何加分項目名稱，請於上方輸入名稱並點擊「保存名稱」。
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {bonusPresets.map((name) => (
              <span
                key={name}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-800 text-xs font-medium"
              >
                <span>{name}</span>
                {!isSettled && (
                  <button
                    type="button"
                    disabled={savingPreset}
                    onClick={() => handleDeletePreset(name)}
                    className="text-amber-700 hover:text-rose-700 transition"
                    title="刪除此名稱"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {participants.length === 0 ? (
        <div className="p-4 rounded-xl bg-[#FAF7F5] border border-[#E7DFD8] text-xs text-[#6B6560]">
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
                    : "bg-[#FAF7F5] border-[#E7DFD8]"
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  {/* 參賽者資訊與即時小計 */}
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-sm text-[#C2410C]">
                        {p.participant_code}
                      </span>
                      <span className="font-semibold text-sm text-[#1A1A1A]">
                        {p.name_or_class}
                      </span>
                      <span className="text-xs text-[#6B6560]">
                        （{p.performance_item}）
                      </span>
                      {bonusSum !== 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 font-mono text-[11px] font-bold">
                          行政 {bonusSum >= 0 ? `+${bonusSum}` : bonusSum} 分
                        </span>
                      )}
                      {p.is_overtime && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/40 text-rose-700 font-mono text-[11px] font-bold">
                          <Clock className="w-3 h-3" />
                          超時 -5 分
                        </span>
                      )}
                      {(bonusSum !== 0 || p.is_overtime) && (
                        <span className="text-[11px] font-mono text-[#6B6560]">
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
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 text-xs"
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
                                className="text-emerald-400 hover:text-rose-700 transition"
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

                  {/* 超時懲罰開關與刪除隊伍按鈕 */}
                  <div className="flex items-center gap-2 shrink-0">
                    <label
                      className={`inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl border text-xs font-bold shrink-0 select-none transition ${
                        p.is_overtime
                          ? "bg-rose-600/25 border-rose-500 text-rose-800"
                          : "bg-white border-[#DDD3CA] text-[#4A4540] hover:border-slate-500"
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

                    {onDeleteParticipant && (
                      <button
                        type="button"
                        disabled={isSettled || busy}
                        onClick={() => {
                          setDeleteError(null);
                          setPendingDeleteParticipant(p);
                        }}
                        aria-label={`刪除隊伍 ${p.participant_code}`}
                        title={
                          isSettled
                            ? "組別已結算，請先解除結算再刪除隊伍"
                            : "刪除參賽隊伍（棄賽）及其評分紀錄"
                        }
                        className="inline-flex items-center justify-center p-2 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/25 text-rose-700 disabled:opacity-40 disabled:cursor-not-allowed transition"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* 點選已保存名稱 + 彈性輸入分數區 */}
                {!isSettled && (
                  <div className="mt-3 pt-3 border-t border-[#E7DFD8] flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {bonusPresets.length > 0 ? (
                        <>
                          <span className="text-[11px] font-semibold text-[#6B6560]">
                            點選帶入項目：
                          </span>
                          {bonusPresets.map((name) => {
                            const selected = draft.name === name;
                            return (
                              <button
                                key={name}
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handleSelectPresetForParticipant(p.id, name)
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition disabled:opacity-50 ${
                                  selected
                                    ? "bg-amber-600/30 border-amber-400 text-amber-100"
                                    : "bg-[#EFEAE6] hover:bg-amber-600/20 hover:border-amber-500/40 border-[#DDD3CA] text-[#2D2926]"
                                }`}
                              >
                                {name}
                              </button>
                            );
                          })}
                        </>
                      ) : (
                        <span className="text-[11px] text-[#8C847D]">
                          可於上方保存常用名稱，或直接手動輸入項目與分數：
                        </span>
                      )}
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleAddBonus(p, draft.name, draft.points);
                      }}
                      className="flex flex-wrap items-center gap-1.5 ml-auto"
                    >
                      <input
                        type="text"
                        value={draft.name}
                        disabled={busy}
                        onChange={(e) =>
                          setDraft(p.id, { name: e.target.value })
                        }
                        placeholder="項目名稱"
                        className="w-36 px-2.5 py-1 bg-white border border-[#DDD3CA] rounded-lg text-xs text-[#1A1A1A] placeholder:text-[#8C847D] focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <input
                        ref={(el) => {
                          pointsInputRefs.current[p.id] = el;
                        }}
                        type="number"
                        step="0.5"
                        value={draft.points}
                        disabled={busy}
                        onChange={(e) =>
                          setDraft(p.id, { points: e.target.value })
                        }
                        placeholder="加分分數"
                        className="w-24 px-2.5 py-1 bg-white border border-[#DDD3CA] rounded-lg text-xs text-[#1A1A1A] font-mono placeholder:text-[#8C847D] focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        新增
                      </button>
                    </form>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {pendingDeleteParticipant && onDeleteParticipant && (
        <AdminConfirmModal
          open
          variant="danger"
          title="確認刪除參賽隊伍"
          confirmLabel="確認刪除隊伍與評分"
          busy={deletingParticipant}
          error={deleteError}
          description={
            <>
              確定要刪除參賽隊伍{" "}
              <strong className="text-[#1A1A1A]">
                {pendingDeleteParticipant.participant_code} —{" "}
                {pendingDeleteParticipant.name_or_class}
              </strong>
              （{pendingDeleteParticipant.performance_item}）嗎？
            </>
          }
          warningText="刪除後將一併移除該隊伍所有已提交的評分紀錄與明細，並自動重新計算各評審席次完成進度，此操作無法復原。"
          onCancel={() =>
            !deletingParticipant && setPendingDeleteParticipant(null)
          }
          onConfirm={async () => {
            setDeletingParticipant(true);
            setDeleteError(null);
            try {
              await onDeleteParticipant(pendingDeleteParticipant.id);
              setPendingDeleteParticipant(null);
            } catch (err) {
              setDeleteError(
                err instanceof Error ? err.message : "刪除參賽隊伍失敗。"
              );
            } finally {
              setDeletingParticipant(false);
            }
          }}
        />
      )}
    </section>
  );
}
