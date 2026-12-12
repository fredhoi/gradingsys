"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";
import {
  Users,
  Copy,
  Check,
  Link2,
  Sparkles,
  ExternalLink,
  Download,
  Printer,
  Minus,
  Plus,
  AlertTriangle,
  X,
  Globe,
} from "lucide-react";
import type { AffectedJudgeReductionGroup } from "./supabaseAdminClient";

interface JudgeDispatchPanelProps {
  globalJudgeCount: number;
  onPreviewReduction: (
    targetCount: number
  ) => Promise<AffectedJudgeReductionGroup[]>;
  onDispatchGlobalJudges: (
    count: number,
    confirmDeleteScored?: boolean
  ) => Promise<void>;
}

function sanitizeFilenameSegment(value: string): string {
  return value.trim().replace(/[\\/:*?"<>|]+/g, "_") || "judge";
}

export function JudgeDispatchPanel({
  globalJudgeCount,
  onPreviewReduction,
  onDispatchGlobalJudges,
}: JudgeDispatchPanelProps) {
  const [judgeCount, setJudgeCount] = useState<number>(globalJudgeCount);
  const [dispatching, setDispatching] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [origin, setOrigin] = useState<string>("");
  const [mounted, setMounted] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<{
    targetCount: number;
    affectedGroups: AffectedJudgeReductionGroup[];
  } | null>(null);

  const canvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});

  useEffect(() => {
    setMounted(true);
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    setJudgeCount(globalJudgeCount);
  }, [globalJudgeCount]);

  const judgeCodes = useMemo(
    () =>
      Array.from({ length: globalJudgeCount }, (_, idx) => {
        const num = String(idx + 1).padStart(2, "0");
        return `Judge-${num}`;
      }),
    [globalJudgeCount]
  );

  // 全場通用專屬連結：僅帶入評審代碼，不綁定特定 groupId
  const buildJudgeUrl = (judgeCode: string) => {
    const base =
      origin || (typeof window !== "undefined" ? window.location.origin : "");
    return `${base}/judge?code=${encodeURIComponent(judgeCode)}`;
  };

  const executeDispatch = async (
    targetCount: number,
    confirmDeleteScored: boolean
  ) => {
    setError(null);
    setSuccessMsg(null);
    setDispatching(true);
    try {
      await onDispatchGlobalJudges(targetCount, confirmDeleteScored);
      setPendingConfirm(null);
      setSuccessMsg(`已將全場評審人數同步更新為 ${targetCount} 位（套用至所有組別）。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "更新全場評審席次失敗。");
    } finally {
      setDispatching(false);
    }
  };

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg(null);
    if (!Number.isInteger(judgeCount) || judgeCount < 1 || judgeCount > 50) {
      setError("評審人數 N 須為 1 至 50 之間的整數。");
      return;
    }

    if (judgeCount < globalJudgeCount) {
      setError(null);
      setDispatching(true);
      try {
        const affectedGroups = await onPreviewReduction(judgeCount);
        if (affectedGroups.length > 0) {
          setPendingConfirm({
            targetCount: judgeCount,
            affectedGroups,
          });
          setDispatching(false);
          return;
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "檢查受影響組別紀錄時發生錯誤。"
        );
        setDispatching(false);
        return;
      }
      setDispatching(false);
    }

    await executeDispatch(judgeCount, false);
  };

  const handleCopyOne = async (judgeCode: string) => {
    try {
      await navigator.clipboard.writeText(buildJudgeUrl(judgeCode));
      setCopiedCode(judgeCode);
      setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleCopyAll = async () => {
    if (judgeCodes.length === 0) return;
    const text = judgeCodes
      .map((code) => `${code}: ${buildJudgeUrl(code)}`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 2000);
    } catch {
      // Ignore
    }
  };

  const handleDownloadPng = (judgeCode: string) => {
    const sourceCanvas = canvasRefs.current[judgeCode];
    if (!sourceCanvas) return;

    const padding = 24;
    const footerHeight = 44;
    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = sourceCanvas.width + padding * 2;
    exportCanvas.height = sourceCanvas.height + padding * 2 + footerHeight;

    const ctx = exportCanvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    ctx.drawImage(sourceCanvas, padding, padding);

    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 16px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      `全場評審通用 — ${judgeCode}`,
      exportCanvas.width / 2,
      sourceCanvas.height + padding + 28
    );

    const dataUrl = exportCanvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `全場評審_${sanitizeFilenameSegment(judgeCode)}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrintAllCards = () => {
    if (typeof window === "undefined" || judgeCodes.length === 0) return;
    window.print();
  };

  return (
    <>
      <section className="bg-white border border-[var(--border-default)] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-sky-400" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-[var(--ink-primary)]">
                  評審席次派發與匿名連結（Judge-01 ~ Judge-N）
                </h2>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/40 text-sky-700 text-[11px] font-bold">
                  <Globe className="w-3 h-3" />
                  全場共用 · 套用至所有組別
                </span>
              </div>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                設定一次評審人數 N 即同步至所有組別（新建組別自動繼承），每位評審整場只需掃描一次專屬連結
              </p>
            </div>
          </div>

          {judgeCodes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--surface-muted)] hover:bg-[var(--border-default)] text-[var(--ink-primary)] text-xs font-semibold transition"
              >
                {copiedAll ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    已複製全部連結
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    複製全部評審連結
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handlePrintAllCards}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-xs font-semibold transition shadow"
              >
                <Printer className="w-3.5 h-3.5" />
                列印所有評審 QR Code 桌卡
              </button>
            </div>
          )}
        </div>

        <form onSubmit={handleDispatch} className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1">
              全場評審人數 N（1 ~ 50）
            </label>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={dispatching || judgeCount <= 1}
                onClick={() => setJudgeCount((c) => Math.max(1, c - 1))}
                className="p-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-strong)] hover:bg-[var(--surface-muted)] disabled:opacity-40 text-[var(--ink-primary)] transition"
                title="減少一位評審"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                type="number"
                min={1}
                max={50}
                disabled={dispatching}
                value={judgeCount}
                onChange={(e) => setJudgeCount(Number(e.target.value))}
                className="w-20 px-3 py-2 bg-[var(--surface-subtle)] border border-[var(--border-strong)] disabled:opacity-60 rounded-xl text-sm text-center text-[var(--ink-primary)] font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <button
                type="button"
                disabled={dispatching || judgeCount >= 50}
                onClick={() => setJudgeCount((c) => Math.min(50, c + 1))}
                className="p-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-strong)] hover:bg-[var(--surface-muted)] disabled:opacity-40 text-[var(--ink-primary)] transition"
                title="增加一位評審"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={dispatching}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-semibold transition shadow"
          >
            <Sparkles className="w-4 h-4" />
            {dispatching
              ? "全場同步套用中..."
              : judgeCount < globalJudgeCount
                ? `套用縮減至 ${judgeCount} 位評審（全場）`
                : "套用全場評審席次"}
          </button>

          <span className="text-xs text-[var(--ink-muted)] py-2">
            目前全場設定：<strong className="font-mono text-[var(--ink-primary)]">{globalJudgeCount}</strong> 位評審
          </span>
        </form>

        {error && <p className="text-xs font-semibold text-rose-700">{error}</p>}
        {successMsg && <p className="text-xs font-semibold text-emerald-700">{successMsg}</p>}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[34rem] overflow-y-auto pr-1">
          {judgeCodes.map((judgeCode) => {
            const url = buildJudgeUrl(judgeCode);
            return (
              <div
                key={judgeCode}
                className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-default)]"
              >
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-[var(--ink-primary)]">
                      {judgeCode}
                    </span>
                    <span className="px-2 py-0.5 rounded-md border bg-emerald-500/15 text-emerald-700 border-emerald-500/30 text-[10px] font-semibold">
                      全場通用
                    </span>
                  </div>

                  <div className="flex items-center gap-1 text-[11px] text-[var(--ink-muted)] break-all">
                    <Link2 className="w-3 h-3 shrink-0 text-[var(--ink-muted)]" />
                    <span className="line-clamp-2">{url}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleCopyOne(judgeCode)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--surface-muted)] hover:bg-[var(--border-default)] text-[var(--ink-primary)] text-[11px] font-medium transition"
                      title="複製評審專屬連結"
                    >
                      {copiedCode === judgeCode ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                          <span>已複製</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>複製連結</span>
                        </>
                      )}
                    </button>
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--surface-muted)] hover:bg-[var(--border-default)] text-[var(--ink-primary)] text-[11px] font-medium transition"
                      title="在新分頁開啟評審端"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>開啟</span>
                    </a>
                  </div>
                </div>

                {/* 高對比白色外框 QR Code + 下載 PNG */}
                <div className="flex flex-col items-center gap-1.5 shrink-0">
                  <div className="p-3 bg-white rounded-lg shadow-sm">
                    {mounted && origin ? (
                      <QRCodeCanvas
                        ref={(el) => {
                          canvasRefs.current[judgeCode] = el;
                        }}
                        value={url}
                        size={240}
                        bgColor="#ffffff"
                        fgColor="#000000"
                        level="M"
                        style={{ width: 96, height: 96 }}
                      />
                    ) : (
                      <div className="w-24 h-24 bg-slate-100 rounded animate-pulse" />
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={!mounted || !origin}
                    onClick={() => handleDownloadPng(judgeCode)}
                    className="inline-flex items-center justify-center gap-1 w-full px-2 py-1 rounded-lg bg-[var(--surface-muted)] hover:bg-[var(--border-default)] disabled:opacity-50 text-[var(--ink-primary)] text-[11px] font-semibold transition"
                  >
                    <Download className="w-3 h-3" />
                    下載 PNG
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 二次確認警告視窗：列出全場所有受影響組別與評分紀錄 */}
      {pendingConfirm && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white border border-rose-500/40 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-900 font-bold text-sm">
                <AlertTriangle className="w-5 h-5 text-rose-600" aria-hidden="true" />
                <span>確認縮減全場評審席次並清除評分</span>
              </div>
              <button
                type="button"
                disabled={dispatching}
                onClick={() => setPendingConfirm(null)}
                className="p-1 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-[var(--ink-primary)] leading-relaxed max-h-[65vh] overflow-y-auto">
              <p>
                您正準備將全場評審人數調降為{" "}
                <strong className="font-mono text-[var(--ink-primary)]">
                  {pendingConfirm.targetCount}
                </strong>{" "}
                位，以下比賽組別中欲移除的評審席次已有正式評分紀錄：
              </p>

              <div className="space-y-2">
                {pendingConfirm.affectedGroups.map((ag) => (
                  <div
                    key={ag.groupId}
                    className="bg-[var(--surface-subtle)] border border-[var(--border-default)] rounded-xl p-3 space-y-1.5"
                  >
                    <div className="font-bold text-[var(--ink-primary)] text-xs">
                      組別：{ag.groupName}
                    </div>
                    <ul className="space-y-1">
                      {ag.scoredJudges.map((sj) => (
                        <li
                          key={`${ag.groupId}-${sj.code}`}
                          className="flex items-center justify-between"
                        >
                          <span className="font-mono font-bold text-rose-700">
                            {sj.code}
                          </span>
                          <span className="text-[var(--ink-muted)]">
                            已有 {sj.count} 筆正式評分紀錄
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              <p className="text-rose-700 font-semibold">
                確定要同步縮減全場評審人數並一併清除以上受影響組別的相關評分與進度紀錄嗎？此操作無法復原。
              </p>
            </div>

            <div className="px-5 py-3.5 bg-[var(--surface-subtle)] border-t border-[var(--border-default)] flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={dispatching}
                onClick={() => setPendingConfirm(null)}
                className="px-4 py-2 rounded-xl bg-[var(--surface-muted)] hover:bg-[var(--border-default)] text-[var(--ink-primary)] text-xs font-semibold transition"
              >
                取消保留
              </button>
              <button
                type="button"
                disabled={dispatching}
                onClick={() => executeDispatch(pendingConfirm.targetCount, true)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold transition"
              >
                {dispatching ? "同步移除中..." : "確定縮減並清除相關評分"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 列印專用評審桌卡（透過 Portal 掛載於 body，僅於 @media print 顯示） */}
      {mounted &&
        judgeCodes.length > 0 &&
        createPortal(
          <div id="judge-qr-print-sheet" aria-hidden="true">
            <div className="print-cards-grid">
              {judgeCodes.map((judgeCode) => {
                const url = buildJudgeUrl(judgeCode);
                return (
                  <div key={judgeCode} className="print-table-card">
                    <div
                      style={{
                        fontSize: "14px",
                        fontWeight: 700,
                        color: "#334155",
                        letterSpacing: "0.04em",
                      }}
                    >
                      全場評審通用桌卡
                    </div>
                    <div
                      style={{
                        fontSize: "28px",
                        fontWeight: 800,
                        fontFamily: "monospace",
                        color: "#000000",
                        marginTop: "4px",
                        marginBottom: "14px",
                      }}
                    >
                      {judgeCode}
                    </div>
                    <div
                      style={{
                        padding: "12px",
                        backgroundColor: "#ffffff",
                        borderRadius: "10px",
                        border: "1px solid #e2e8f0",
                      }}
                    >
                      <QRCodeSVG
                        value={url}
                        size={210}
                        bgColor="#ffffff"
                        fgColor="#000000"
                        level="M"
                      />
                    </div>
                    <div
                      style={{
                        fontSize: "12px",
                        fontWeight: 600,
                        color: "#1e293b",
                        marginTop: "12px",
                      }}
                    >
                      請使用手機或平板相機掃碼進入評分（全場組別通用）
                    </div>
                    <div
                      style={{
                        fontSize: "10px",
                        color: "#475569",
                        marginTop: "4px",
                        wordBreak: "break-all",
                        maxWidth: "240px",
                      }}
                    >
                      {url}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
