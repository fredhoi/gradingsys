"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Sliders,
  Plus,
  Trash2,
  Award,
  Save,
  Lock,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import type {
  GroupCriterionRow,
  GroupStatus,
  SpecialAwardRow,
} from "@/types/database";
import {
  roundToTwoDecimals,
  validateGroupCriteria,
  type CriterionConfig,
} from "@/lib/scoringEngine";

interface CriteriaConfigPanelProps {
  groupId: string;
  groupStatus: GroupStatus;
  criteria: GroupCriterionRow[];
  specialAwards: SpecialAwardRow[];
  onSaveCriteria: (criteria: CriterionConfig[]) => Promise<void>;
  onAddSpecialAward: (awardName: string, criterionId: string) => Promise<void>;
  onRemoveSpecialAward: (awardId: string) => Promise<void>;
}

interface EditableCriterion {
  localId: string;
  name: string;
  weight: string;
  description: string;
}

export function CriteriaConfigPanel({
  groupId,
  groupStatus,
  criteria,
  specialAwards,
  onSaveCriteria,
  onAddSpecialAward,
  onRemoveSpecialAward,
}: CriteriaConfigPanelProps) {
  const [rows, setRows] = useState<EditableCriterion[]>([]);
  const [savingCriteria, setSavingCriteria] = useState(false);
  const [criteriaMsg, setCriteriaMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [newAwardName, setNewAwardName] = useState("");
  const [newAwardCriterionId, setNewAwardCriterionId] = useState("");
  const [savingAward, setSavingAward] = useState(false);
  const [awardError, setAwardError] = useState<string | null>(null);

  const isCriteriaLocked = groupStatus !== "draft";
  const isAwardsLocked = groupStatus === "settled";

  useEffect(() => {
    setRows(
      criteria.map((c, i) => ({
        localId: c.id || `crit-${i}`,
        name: c.name,
        weight: String(c.weight),
        description: c.description ?? "",
      }))
    );
    setCriteriaMsg(null);
  }, [groupId, criteria]);

  useEffect(() => {
    if (criteria.length > 0 && !criteria.some((c) => c.id === newAwardCriterionId)) {
      setNewAwardCriterionId(criteria[0].id);
    }
  }, [criteria, newAwardCriterionId]);

  const weightSum = useMemo(() => {
    const total = rows.reduce((acc, r) => {
      const val = Number(r.weight);
      return acc + (Number.isFinite(val) ? val : 0);
    }, 0);
    return roundToTwoDecimals(total);
  }, [rows]);

  const isSumValid = Math.abs(weightSum - 100) <= 1e-6;

  const isDirty = useMemo(() => {
    if (rows.length !== criteria.length) return true;
    return rows.some(
      (r, idx) =>
        r.name.trim() !== criteria[idx].name ||
        Number(r.weight) !== criteria[idx].weight ||
        r.description.trim() !== (criteria[idx].description ?? "").trim()
    );
  }, [rows, criteria]);

  const handleAddRow = () => {
    setRows((prev) => [
      ...prev,
      {
        localId: `new-${Date.now()}-${prev.length}`,
        name: "",
        weight: "0",
        description: "",
      },
    ]);
    setCriteriaMsg(null);
  };

  const handleRemoveRow = (localId: string) => {
    setRows((prev) => prev.filter((r) => r.localId !== localId));
    setCriteriaMsg(null);
  };

  const handleSave = async () => {
    setCriteriaMsg(null);
    const parsed: CriterionConfig[] = rows.map((r) => ({
      name: r.name.trim(),
      weight: Number(r.weight),
      description: r.description.trim(),
    }));

    try {
      validateGroupCriteria(parsed);
    } catch (err) {
      setCriteriaMsg({
        type: "err",
        text: err instanceof Error ? err.message : "評分項目設定驗證失敗。",
      });
      return;
    }

    setSavingCriteria(true);
    try {
      await onSaveCriteria(parsed);
      setCriteriaMsg({
        type: "ok",
        text: "已儲存全組統一評分標準（權重總和 100%）。",
      });
    } catch (err) {
      setCriteriaMsg({
        type: "err",
        text: err instanceof Error ? err.message : "儲存評分標準失敗。",
      });
    } finally {
      setSavingCriteria(false);
    }
  };

  const handleAddAward = async (e: React.FormEvent) => {
    e.preventDefault();
    setAwardError(null);
    if (!newAwardName.trim()) {
      setAwardError("請輸入單項獎名稱（例如：最具創意獎）。");
      return;
    }
    if (!newAwardCriterionId) {
      setAwardError("請選擇綁定的評分項目。");
      return;
    }

    setSavingAward(true);
    try {
      await onAddSpecialAward(newAwardName.trim(), newAwardCriterionId);
      setNewAwardName("");
    } catch (err) {
      setAwardError(err instanceof Error ? err.message : "新增單項獎失敗。");
    } finally {
      setSavingAward(false);
    }
  };

  const criterionNameById = new Map(criteria.map((c) => [c.id, c.name]));

  return (
    <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-6">
      {/* 統一評分標準設定 */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-5 h-5 text-indigo-400" />
            <div>
              <h2 className="text-base font-bold text-white">
                全組統一評分標準與權重
              </h2>
              <p className="text-xs text-slate-400">
                同組所有參賽者強制套用相同評分項目與百分比（禁止個別參賽者自訂權重）
              </p>
            </div>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border text-xs font-bold ${
              isSumValid
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                : "bg-rose-500/15 text-rose-300 border-rose-500/30"
            }`}
          >
            {isSumValid ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5" />
            )}
            權重總和：{weightSum}% / 100%
          </div>
        </div>

        {isCriteriaLocked && (
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-slate-300">
            <Lock className="w-4 h-4 text-amber-400 shrink-0" />
            組別已進入「{groupStatus === "active" ? "開放評分中" : "已結算鎖定"}」，為確保公平性，評分項目與權重已鎖定不可修改。
          </div>
        )}

        <div className="space-y-3">
          {rows.map((row, idx) => (
            <div
              key={row.localId}
              className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2"
            >
              <div className="grid grid-cols-12 gap-2.5 items-center">
                <div className="col-span-7 sm:col-span-8">
                  <input
                    type="text"
                    disabled={isCriteriaLocked}
                    value={row.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRows((prev) =>
                        prev.map((r) =>
                          r.localId === row.localId ? { ...r, name: val } : r
                        )
                      );
                    }}
                    placeholder={`評分項目 ${idx + 1}（如：技巧、創意、台風）`}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 disabled:opacity-60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="col-span-3 sm:col-span-3 relative">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max="100"
                    disabled={isCriteriaLocked}
                    value={row.weight}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRows((prev) =>
                        prev.map((r) =>
                          r.localId === row.localId ? { ...r, weight: val } : r
                        )
                      );
                    }}
                    className="w-full pl-3 pr-7 py-2 bg-slate-950 border border-slate-700 disabled:opacity-60 rounded-xl text-sm text-white font-mono text-right focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                    %
                  </span>
                </div>
                <div className="col-span-2 sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    disabled={isCriteriaLocked || rows.length <= 1}
                    onClick={() => handleRemoveRow(row.localId)}
                    className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-slate-800 disabled:opacity-30 transition"
                    title="移除項目"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {isCriteriaLocked ? (
                row.description.trim() ? (
                  <p className="px-1 text-xs text-slate-400 leading-relaxed whitespace-pre-line break-words">
                    {row.description.trim()}
                  </p>
                ) : null
              ) : (
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-400">
                    評分說明 / 細則（選填）
                  </label>
                  <textarea
                    rows={2}
                    value={row.description}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRows((prev) =>
                        prev.map((r) =>
                          r.localId === row.localId
                            ? { ...r, description: val }
                            : r
                        )
                      );
                    }}
                    placeholder="例如：音準穩定度、節奏感、情感表達（可留空）"
                    className="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
                  />
                </div>
              )}
            </div>
          ))}
        </div>

        {criteriaMsg && (
          <div
            className={`px-3.5 py-2.5 rounded-xl border text-xs ${
              criteriaMsg.type === "ok"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                : "bg-rose-500/10 border-rose-500/30 text-rose-300"
            }`}
          >
            {criteriaMsg.text}
          </div>
        )}

        {!isCriteriaLocked && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={handleAddRow}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
            >
              <Plus className="w-4 h-4" />
              新增評分項目
            </button>

            <button
              type="button"
              disabled={savingCriteria || !isSumValid}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold transition shadow"
            >
              <Save className="w-4 h-4" />
              {savingCriteria
                ? "儲存中..."
                : isDirty
                ? "儲存評分標準（須為 100%）"
                : "已儲存"}
            </button>
          </div>
        )}
      </div>

      {/* 單項最高分獎設定 */}
      <div className="pt-5 border-t border-slate-800 space-y-3.5">
        <div className="flex items-center gap-2">
          <Award className="w-5 h-5 text-amber-400" />
          <div>
            <h3 className="text-sm font-bold text-white">
              自訂單項最高分獎（Special Awards）
            </h3>
            <p className="text-xs text-slate-400">
              綁定至特定評分項目，結算時自動頒發給該單項原始平均分最高者（支援並列）
            </p>
          </div>
        </div>

        {specialAwards.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {specialAwards.map((award) => (
              <div
                key={award.id}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200"
              >
                <span className="font-semibold">{award.award_name}</span>
                <span className="text-amber-400/80">
                  → {criterionNameById.get(award.criterion_id) ?? "未知項目"}
                </span>
                {!isAwardsLocked && (
                  <button
                    type="button"
                    onClick={() => onRemoveSpecialAward(award.id)}
                    className="text-amber-300/70 hover:text-rose-400 transition ml-1"
                    title="刪除單項獎"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500">尚未設定單項最高分獎（可選填）。</p>
        )}

        {!isAwardsLocked && criteria.length > 0 && (
          <form onSubmit={handleAddAward} className="grid grid-cols-12 gap-2.5">
            <input
              type="text"
              value={newAwardName}
              onChange={(e) => setNewAwardName(e.target.value)}
              placeholder="獎項名稱（如：最具創意獎）"
              className="col-span-12 sm:col-span-5 px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <select
              value={newAwardCriterionId}
              onChange={(e) => setNewAwardCriterionId(e.target.value)}
              className="col-span-8 sm:col-span-4 px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              {criteria.map((c) => (
                <option key={c.id} value={c.id} className="bg-slate-900">
                  綁定：{c.name} ({c.weight}%)
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={savingAward}
              className="col-span-4 sm:col-span-3 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold transition"
            >
              <Plus className="w-3.5 h-3.5" />
              {savingAward ? "新增中" : "新增單項獎"}
            </button>
          </form>
        )}

        {awardError && (
          <p className="text-xs text-rose-400">{awardError}</p>
        )}
      </div>
    </section>
  );
}
