"use client";

import React, { useMemo, useState } from "react";
import Papa from "papaparse";
import {
  X,
  Upload,
  Download,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
  ShieldAlert,
  Wand2,
} from "lucide-react";
import type { CsvParticipantInput } from "./supabaseAdminClient";

interface CsvImportModalProps {
  existingGroupNames: string[];
  onClose: () => void;
  onCreateGroup: (
    groupName: string,
    participants: CsvParticipantInput[]
  ) => Promise<void>;
}

type ColumnSelection = number | "auto" | "none";

const CODE_ALIASES = ["參賽編號", "編號", "號碼", "序號", "id", "no", "code"];
const NAME_ALIASES = ["姓名/班級", "姓名", "班級", "參賽者", "隊伍", "選手", "name", "class", "participant"];
const ITEM_ALIASES = ["表演項目", "項目", "曲目", "節目", "才藝", "item", "performance", "song"];

function matchAlias(headers: string[], aliases: string[], used: Set<number>): number | null {
  const normalized = headers.map((h) => h.trim().toLowerCase());

  // 1. 優先精確比對
  for (let i = 0; i < normalized.length; i++) {
    if (used.has(i)) continue;
    if (aliases.some((alias) => normalized[i] === alias.toLowerCase())) {
      return i;
    }
  }

  // 2. 次優先部分包含比對
  for (let i = 0; i < normalized.length; i++) {
    if (used.has(i)) continue;
    if (aliases.some((alias) => normalized[i].includes(alias.toLowerCase()))) {
      return i;
    }
  }

  return null;
}

function detectDefaultMapping(headers: string[]): {
  codeCol: ColumnSelection;
  nameCol: ColumnSelection;
  itemCol: ColumnSelection;
} {
  const used = new Set<number>();

  let codeIdx = matchAlias(headers, CODE_ALIASES, used);
  if (codeIdx !== null) used.add(codeIdx);

  let nameIdx = matchAlias(headers, NAME_ALIASES, used);
  if (nameIdx !== null) used.add(nameIdx);

  let itemIdx = matchAlias(headers, ITEM_ALIASES, used);
  if (itemIdx !== null) used.add(itemIdx);

  const anyMatched = codeIdx !== null || nameIdx !== null || itemIdx !== null;

  if (!anyMatched) {
    // 標題完全不符時，依欄位順序自動帶入（第 1 欄→編號、第 2 欄→姓名/班級、第 3 欄→表演項目）
    return {
      codeCol: headers.length >= 1 ? 0 : "auto",
      nameCol: headers.length >= 2 ? 1 : "none",
      itemCol: headers.length >= 3 ? 2 : "none",
    };
  }

  return {
    codeCol: codeIdx !== null ? codeIdx : "auto",
    nameCol: nameIdx !== null ? nameIdx : "none",
    itemCol: itemIdx !== null ? itemIdx : "none",
  };
}

function formatAutoCode(index: number): string {
  return String(index + 1).padStart(2, "0");
}

export function CsvImportModal({
  existingGroupNames,
  onClose,
  onCreateGroup,
}: CsvImportModalProps) {
  const [groupName, setGroupName] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [codeCol, setCodeCol] = useState<ColumnSelection>("auto");
  const [nameCol, setNameCol] = useState<ColumnSelection>("none");
  const [itemCol, setItemCol] = useState<ColumnSelection>("none");
  const [parseError, setParseError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleDownloadSampleCsv = () => {
    const sampleRows = [
      ["參賽編號", "姓名/班級", "表演項目"],
      ["A01", "王小明 / 3年2班", "自彈自唱《晴天》"],
      ["A02", "李美華 / 2年5班", "流行獨唱《小幸運》"],
      ["A03", "張大偉 / 1年1班", "民謠吉他《稻香》"],
    ];
    const csvContent =
      "\uFEFF" +
      sampleRows
        .map((row) =>
          row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")
        )
        .join("\r\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "talent_contest_sample.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setParseError(null);
    setHeaders([]);
    setRawRows([]);

    Papa.parse<string[]>(file, {
      header: false,
      skipEmptyLines: "greedy",
      complete: (results) => {
        if (results.errors.length > 0 && results.data.length === 0) {
          setParseError(`CSV 解析錯誤：${results.errors[0].message}`);
          return;
        }

        const cleanedMatrix = results.data
          .map((row, rowIndex) =>
            row.map((cell, cellIndex) => {
              const stripped =
                rowIndex === 0 && cellIndex === 0
                  ? String(cell ?? "").replace(/^\uFEFF/, "")
                  : String(cell ?? "");
              return stripped.trim();
            })
          )
          .filter((row) => row.some((cell) => cell.length > 0));

        if (cleanedMatrix.length < 2) {
          setParseError("CSV 至少需要標題列與一筆參賽者資料列。");
          return;
        }

        const headerRow = cleanedMatrix[0].map((h, idx) => h || `欄位 ${idx + 1}`);
        const dataRows = cleanedMatrix.slice(1);

        const detected = detectDefaultMapping(headerRow);
        setHeaders(headerRow);
        setRawRows(dataRows);
        setCodeCol(detected.codeCol);
        setNameCol(detected.nameCol);
        setItemCol(detected.itemCol);
      },
      error: (err) => {
        setParseError(`讀取檔案失敗：${err.message}`);
      },
    });
  };

  const { participants, duplicateCodeWarning } = useMemo(() => {
    if (rawRows.length === 0) {
      return { participants: [] as CsvParticipantInput[], duplicateCodeWarning: null as string | null };
    }

    const usedCodes = new Set<string>();
    let dupWarning: string | null = null;
    const mapped: CsvParticipantInput[] = [];

    for (let i = 0; i < rawRows.length; i++) {
      const row = rawRows[i];
      const rawCode = typeof codeCol === "number" ? (row[codeCol] ?? "").trim() : "";
      let participantCode = rawCode || formatAutoCode(i);

      if (usedCodes.has(participantCode)) {
        dupWarning = `偵測到重複的參賽編號「${participantCode}」，系統已自動為重複列加上後綴以利匯入，或可改選「自動產生序號」。`;
        let suffix = 2;
        while (usedCodes.has(`${participantCode}-${suffix}`)) {
          suffix++;
        }
        participantCode = `${participantCode}-${suffix}`;
      }
      usedCodes.add(participantCode);

      const rawName = typeof nameCol === "number" ? (row[nameCol] ?? "").trim() : "";
      const rawItem = typeof itemCol === "number" ? (row[itemCol] ?? "").trim() : "";

      mapped.push({
        participant_code: participantCode,
        name_or_class: rawName || "-",
        performance_item: rawItem || "-",
      });
    }

    return { participants: mapped, duplicateCodeWarning: dupWarning };
  }, [rawRows, codeCol, nameCol, itemCol]);

  const handleConfirmCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = groupName.trim();
    if (!trimmed) {
      setParseError("請輸入新的比賽組別名稱。");
      return;
    }
    if (existingGroupNames.includes(trimmed)) {
      setParseError(
        `組別名稱「${trimmed}」已存在！為保護歷史資料不被覆蓋，請使用全新的組別名稱。`
      );
      return;
    }
    if (participants.length === 0) {
      setParseError("請先上傳有效的 CSV 名單檔案。");
      return;
    }

    setSubmitting(true);
    setParseError(null);
    try {
      await onCreateGroup(trimmed, participants);
      onClose();
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "建立組別失敗。");
    } finally {
      setSubmitting(false);
    }
  };

  const parseSelectValue = (val: string): ColumnSelection => {
    if (val === "auto") return "auto";
    if (val === "none") return "none";
    return Number(val);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-indigo-400" />
            <h2 className="text-base font-bold text-white">
              匯入新比賽組別 (CSV 彈性欄位建檔)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleConfirmCreate} className="p-6 space-y-5 overflow-y-auto">
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-indigo-200 text-xs">
            <ShieldAlert className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">多組別資料隔離與歷史永久保存</p>
              <p className="text-indigo-300/80 mt-0.5">
                每次上傳 CSV 皆會建立獨立的組別 ID（groupId），絕對不會覆蓋或刪除任何既有組別的評分明細與結算報表。
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              1. 比賽組別名稱（Group Name）<span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              required
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="例如：2026 高中部歌唱組、國中組熱舞賽"
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-300">
                2. 上傳參賽者名單 (.csv) <span className="text-rose-400">*</span>
              </label>
              <button
                type="button"
                onClick={handleDownloadSampleCsv}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-400 hover:text-indigo-300 transition"
              >
                <Download className="w-3.5 h-3.5" />
                下載標準範例 CSV
              </button>
            </div>

            <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-700 hover:border-indigo-500 rounded-xl p-6 bg-slate-950/60 cursor-pointer transition">
              <Upload className="w-7 h-7 text-slate-400 mb-2" />
              <span className="text-sm font-medium text-slate-200">
                {fileName ? `已選擇：${fileName}` : "點擊選擇 .csv 檔案"}
              </span>
              <span className="text-xs text-slate-500 mt-1">
                支援任意欄位名稱與 1 欄、2 欄或 3 欄以上格式，上傳後可自由對應欄位
              </span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>

          {headers.length > 0 && (
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-sky-300">
                <Wand2 className="w-4 h-4" />
                <span>3. 欄位對應設定（已自動配對，可依需求自由調整）</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    參賽編號
                  </label>
                  <select
                    value={String(codeCol)}
                    onChange={(e) => setCodeCol(parseSelectValue(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="auto">自動產生序號（01, 02...）</option>
                    {headers.map((h, idx) => (
                      <option key={`code-${idx}`} value={String(idx)}>
                        第 {idx + 1} 欄：{h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    姓名/班級
                  </label>
                  <select
                    value={String(nameCol)}
                    onChange={(e) => setNameCol(parseSelectValue(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="none">留空（預設填入 &quot;-&quot;）</option>
                    {headers.map((h, idx) => (
                      <option key={`name-${idx}`} value={String(idx)}>
                        第 {idx + 1} 欄：{h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    表演項目
                  </label>
                  <select
                    value={String(itemCol)}
                    onChange={(e) => setItemCol(parseSelectValue(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="none">留空（預設填入 &quot;-&quot;）</option>
                    {headers.map((h, idx) => (
                      <option key={`item-${idx}`} value={String(idx)}>
                        第 {idx + 1} 欄：{h}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {duplicateCodeWarning && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <span>{duplicateCodeWarning}</span>
            </div>
          )}

          {parseError && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}

          {participants.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                已成功解析 {participants.length} 位參賽者名單預覽
              </div>
              <div className="max-h-48 overflow-y-auto border border-slate-800 rounded-xl bg-slate-950">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 text-slate-400 sticky top-0">
                    <tr>
                      <th className="px-3 py-2">參賽編號</th>
                      <th className="px-3 py-2">姓名/班級</th>
                      <th className="px-3 py-2">表演項目</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-slate-200">
                    {participants.map((p) => (
                      <tr key={p.participant_code}>
                        <td className="px-3 py-2 font-mono font-semibold text-indigo-300">
                          {p.participant_code}
                        </td>
                        <td className="px-3 py-2">{p.name_or_class}</td>
                        <td className="px-3 py-2">{p.performance_item}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting || participants.length === 0 || !groupName.trim()}
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold transition shadow"
            >
              {submitting ? "建檔中..." : "確認建立獨立組別"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
