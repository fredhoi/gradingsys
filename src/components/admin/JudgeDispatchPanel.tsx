"use client";

import React, { useEffect, useRef, useState } from "react";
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
} from "lucide-react";
import type { GroupJudgeRow, GroupStatus } from "@/types/database";

interface JudgeDispatchPanelProps {
  groupId: string;
  groupName: string;
  groupStatus: GroupStatus;
  judges: GroupJudgeRow[];
  onDispatchJudges: (count: number) => Promise<void>;
}

const JUDGE_STATUS_LABEL: Record<
  GroupJudgeRow["status"],
  { text: string; cls: string }
> = {
  pending: { text: "待登入", cls: "bg-slate-800 text-slate-300 border-slate-700" },
  active: { text: "評分中", cls: "bg-sky-500/15 text-sky-300 border-sky-500/30" },
  completed: { text: "已完成", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
  revoked: { text: "已撤銷", cls: "bg-rose-500/15 text-rose-300 border-rose-500/30" },
};

function sanitizeFilenameSegment(value: string): string {
  return value.trim().replace(/[\\/:*?"<>|]+/g, "_") || "group";
}

export function JudgeDispatchPanel({
  groupId,
  groupName,
  groupStatus,
  judges,
  onDispatchJudges,
}: JudgeDispatchPanelProps) {
  const [judgeCount, setJudgeCount] = useState<number>(Math.max(judges.length, 3));
  const [dispatching, setDispatching] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState<string>("");
  const [mounted, setMounted] = useState(false);

  const canvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});

  useEffect(() => {
    setMounted(true);
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    if (judges.length > 0) {
      setJudgeCount(judges.length);
    }
  }, [groupId, judges.length]);

  const buildJudgeUrl = (judgeCode: string) => {
    const base = origin || (typeof window !== "undefined" ? window.location.origin : "");
    return `${base}/judge?groupId=${encodeURIComponent(groupId)}&code=${encodeURIComponent(
      judgeCode
    )}`;
  };

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setDispatching(true);
    try {
      await onDispatchJudges(judgeCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : "產生評審連結失敗。");
    } finally {
      setDispatching(false);
    }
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
    if (judges.length === 0) return;
    const text = judges
      .map((j) => `${j.judge_code}: ${buildJudgeUrl(j.judge_code)}`)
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
      `${groupName} — ${judgeCode}`,
      exportCanvas.width / 2,
      sourceCanvas.height + padding + 28
    );

    const dataUrl = exportCanvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `${sanitizeFilenameSegment(groupName)}_${sanitizeFilenameSegment(
      judgeCode
    )}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrintAllCards = () => {
    if (typeof window === "undefined" || judges.length === 0) return;
    window.print();
  };

  return (
    <>
      <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-sky-400" />
            <div>
              <h2 className="text-base font-bold text-white">
                評審席次派發與匿名連結（Judge-01 ~ Judge-N）
              </h2>
              <p className="text-xs text-slate-400">
                設定評審人數 N，即時產生專屬登入連結與高對比 QR Code
              </p>
            </div>
          </div>

          {judges.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
              >
                {copiedAll ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition shadow"
              >
                <Printer className="w-3.5 h-3.5" />
                列印所有評審 QR Code 桌卡
              </button>
            </div>
          )}
        </div>

        <form onSubmit={handleDispatch} className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              評審人數 N（1 ~ 50）
            </label>
            <input
              type="number"
              min={1}
              max={50}
              disabled={groupStatus === "settled"}
              value={judgeCount}
              onChange={(e) => setJudgeCount(Number(e.target.value))}
              className="w-32 px-3 py-2 bg-slate-950 border border-slate-700 disabled:opacity-60 rounded-xl text-sm text-white font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <button
            type="submit"
            disabled={dispatching || groupStatus === "settled"}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-semibold transition shadow"
          >
            <Sparkles className="w-4 h-4" />
            {dispatching ? "產生中..." : "產生 / 更新匿名評審連結"}
          </button>
        </form>

        {error && <p className="text-xs text-rose-400">{error}</p>}

        {judges.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400">
            尚未產生評審席次，請設定人數 N 並點擊產生。
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[34rem] overflow-y-auto pr-1">
            {judges.map((judge) => {
              const st = JUDGE_STATUS_LABEL[judge.status];
              const url = buildJudgeUrl(judge.judge_code);
              return (
                <div
                  key={judge.id}
                  className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-slate-950 border border-slate-800"
                >
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-white">
                        {judge.judge_code}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${st.cls}`}
                      >
                        {st.text}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 text-[11px] text-slate-400 break-all">
                      <Link2 className="w-3 h-3 shrink-0 text-slate-500" />
                      <span className="line-clamp-2">{url}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleCopyOne(judge.judge_code)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium transition"
                        title="複製評審專屬連結"
                      >
                        {copiedCode === judge.judge_code ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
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
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium transition"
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
                            canvasRefs.current[judge.judge_code] = el;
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
                      onClick={() => handleDownloadPng(judge.judge_code)}
                      className="inline-flex items-center justify-center gap-1 w-full px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-[11px] font-semibold transition"
                    >
                      <Download className="w-3 h-3" />
                      下載 PNG
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 列印專用評審桌卡（透過 Portal 掛載於 body，僅於 @media print 顯示） */}
      {mounted &&
        judges.length > 0 &&
        createPortal(
          <div id="judge-qr-print-sheet" aria-hidden="true">
            <div className="print-cards-grid">
              {judges.map((judge) => {
                const url = buildJudgeUrl(judge.judge_code);
                return (
                  <div key={judge.id} className="print-table-card">
                    <div
                      style={{
                        fontSize: "14px",
                        fontWeight: 700,
                        color: "#334155",
                        letterSpacing: "0.04em",
                      }}
                    >
                      {groupName}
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
                      {judge.judge_code}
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
                      請使用手機或平板相機掃碼進入評分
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
