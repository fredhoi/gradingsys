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
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";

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
    <Modal
      open
      onClose={onClose}
      closeDisabled={submitting}
      titleId="csv-import-modal-title"
      maxWidthClass="sm:max-w-2xl"
    >
      <div className="px-6 py-4 border-b border-[var(--border-default)] bg-[var(--surface-subtle)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <FileSpreadsheet
            className="w-5 h-5 text-[var(--brand-accent)] shrink-0"
            aria-hidden="true"
          />
          <h2
            id="csv-import-modal-title"
            className="text-base font-bold text-[var(--ink-primary)] truncate"
          >
            匯入新比賽組別 (CSV 彈性欄位建檔)
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          aria-label="關閉視窗"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-muted)] disabled:opacity-50 transition-colors"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleConfirmCreate} className="p-6 space-y-5 overflow-y-auto">
        <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[var(--brand-accent-soft)] border border-orange-200 text-[var(--brand-accent-ink)] text-xs leading-relaxed">
          <ShieldAlert
            className="w-4 h-4 text-[var(--brand-accent)] shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div>
            <p className="font-bold">多組別資料隔離與歷史永久保存</p>
            <p className="mt-0.5 opacity-90">
              每次上傳 CSV 皆會建立獨立的組別 ID（groupId），絕對不會覆蓋或刪除任何既有組別的評分明細與結算報表。
            </p>
          </div>
        </div>

        <div>
          <label
            htmlFor="csv-group-name"
            className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5"
          >
            1. 比賽組別名稱（Group Name）<span className="text-rose-600">*</span>
          </label>
          <input
            id="csv-group-name"
            type="text"
            required
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="例如：2026 高中部歌唱組、國中組熱舞賽"
            className="w-full min-h-[44px] px-3.5 py-2.5 bg-[var(--surface-subtle)] border border-[var(--border-strong)] rounded-xl text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--ink-secondary)]">
              2. 上傳參賽者名單 (.csv) <span className="text-rose-600">*</span>
            </span>
            <button
              type="button"
              onClick={handleDownloadSampleCsv}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--brand-accent)] hover:text-[var(--brand-accent-hover)] transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              下載標準範例 CSV
            </button>
          </div>

          <label className="flex flex-col items-center justify-center border-2 border-dashed border-[var(--border-strong)] hover:border-[var(--brand-accent)] rounded-2xl p-6 bg-[var(--surface-subtle)] cursor-pointer transition-colors">
            <Upload
              className="w-7 h-7 text-[var(--ink-muted)] mb-2"
              aria-hidden="true"
            />
            <span className="text-sm font-semibold text-[var(--ink-primary)]">
              {fileName ? `已選擇：${fileName}` : "點擊選擇 .csv 檔案"}
            </span>
            <span className="text-xs text-[var(--ink-muted)] mt-1 text-center">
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
          <div className="p-4 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-default)] space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-sky-700">
              <Wand2 className="w-4 h-4" aria-hidden="true" />
              <span>3. 欄位對應設定（已自動配對，可依需求自由調整）</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="csv-map-code"
                  className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                >
                  參賽編號
                </label>
                <select
                  id="csv-map-code"
                  value={String(codeCol)}
                  onChange={(e) => setCodeCol(parseSelectValue(e.target.value))}
                  className="w-full min-h-[40px] px-2.5 py-2 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-strong)] text-xs text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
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
                <label
                  htmlFor="csv-map-name"
                  className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                >
                  姓名/班級
                </label>
                <select
                  id="csv-map-name"
                  value={String(nameCol)}
                  onChange={(e) => setNameCol(parseSelectValue(e.target.value))}
                  className="w-full min-h-[40px] px-2.5 py-2 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-strong)] text-xs text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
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
                <label
                  htmlFor="csv-map-item"
                  className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1"
                >
                  表演項目
                </label>
                <select
                  id="csv-map-item"
                  value={String(itemCol)}
                  onChange={(e) => setItemCol(parseSelectValue(e.target.value))}
                  className="w-full min-h-[40px] px-2.5 py-2 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-strong)] text-xs text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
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
          <Alert variant="warning">{duplicateCodeWarning}</Alert>
        )}

        {parseError && <Alert variant="danger">{parseError}</Alert>}

        {participants.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              已成功解析 {participants.length} 位參賽者名單預覽
            </div>
            <div className="max-h-48 overflow-y-auto border border-[var(--border-default)] rounded-xl bg-[var(--surface-subtle)]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--surface-elevated)] text-[var(--ink-muted)] border-b border-[var(--border-default)] sticky top-0">
                  <tr>
                    <th className="px-3 py-2 font-semibold">參賽編號</th>
                    <th className="px-3 py-2 font-semibold">姓名/班級</th>
                    <th className="px-3 py-2 font-semibold">表演項目</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)] text-[var(--ink-primary)]">
                  {participants.map((p) => (
                    <tr key={p.participant_code}>
                      <td className="px-3 py-2 font-mono font-bold text-[var(--brand-accent-ink)]">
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

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-default)]">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={submitting}
          >
            取消
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            loading={submitting}
            disabled={participants.length === 0 || !groupName.trim()}
          >
            {submitting ? "建檔中..." : "確認建立獨立組別"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
