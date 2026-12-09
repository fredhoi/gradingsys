"use client";

import React, { useState } from "react";
import { KeyRound, ShieldCheck, ArrowRight, Sparkles } from "lucide-react";
import { isSupabaseConfigured } from "./judgeClient";

interface JudgeEntryGateProps {
  initialCode?: string;
  onEnter: (judgeCode: string) => void;
}

const QUICK_CODES = ["Judge-01", "Judge-02", "Judge-03"];

export function JudgeEntryGate({ initialCode = "", onEnter }: JudgeEntryGateProps) {
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState("");
  const supabaseReady = isSupabaseConfigured();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) {
      setError("請輸入評審代碼（例如 Judge-01）");
      return;
    }
    setError("");
    onEnter(trimmed);
  };

  return (
    <div className="min-h-screen flex flex-col justify-center px-4 py-8 bg-gradient-to-b from-slate-900 via-slate-900 to-indigo-950 text-white">
      <div className="w-full max-w-md mx-auto">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 mb-4">
            <ShieldCheck className="w-8 h-8 text-amber-300" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            才藝比賽評審端
          </h1>
          <p className="mt-2 text-sm text-slate-300">
            請輸入您的專屬評審代碼，或透過管理員發送的專屬連結進入評分。
          </p>
        </div>

        <div className="bg-white text-slate-900 rounded-2xl shadow-xl p-6 border border-slate-200">
          {!supabaseReady && (
            <div className="mb-4 flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs font-medium text-amber-900">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Demo 模式：未偵測到 Supabase 設定，評分資料將安全暫存於本機瀏覽器。
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="judge-code-input"
                className="block text-sm font-semibold text-slate-700 mb-1.5"
              >
                評審代碼（Access Code）
              </label>
              <div className="relative">
                <KeyRound className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="judge-code-input"
                  type="text"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    if (error) setError("");
                  }}
                  placeholder="例如：Judge-01"
                  autoComplete="off"
                  autoCapitalize="characters"
                  className="w-full h-12 pl-11 pr-4 rounded-xl border border-slate-300 text-base font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
                />
              </div>
              {error && (
                <p className="mt-1.5 text-xs font-medium text-rose-600">{error}</p>
              )}
            </div>

            <button
              type="submit"
              className="w-full h-12 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white font-bold text-base flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
            >
              <span>進入評分系統</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </form>

          {!supabaseReady && (
            <div className="mt-5 pt-4 border-t border-slate-100">
              <p className="text-xs font-medium text-slate-500 mb-2">
                快速體驗評審身分：
              </p>
              <div className="flex flex-wrap gap-2">
                {QUICK_CODES.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onEnter(preset)}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-xs font-semibold text-slate-700 border border-slate-200 transition-colors cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
