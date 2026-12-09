"use client";

import React, { useState } from "react";
import { ShieldCheck, Lock, KeyRound, AlertCircle, Database } from "lucide-react";
import {
  isSupabaseConfigured,
  loginAdminWithPassword,
  type AdminSession,
} from "./supabaseAdminClient";

interface AdminLoginGateProps {
  onAuthenticated: (session: AdminSession) => void;
}

export function AdminLoginGate({ onAuthenticated }: AdminLoginGateProps) {
  const supabaseReady = isSupabaseConfigured();
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session = await loginAdminWithPassword(password);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "登入失敗，請再試一次。");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        <div className="bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-6">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-white/15 rounded-xl backdrop-blur">
              <ShieldCheck className="w-7 h-7 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white tracking-tight">
                才藝比賽實時評分系統
              </h1>
              <p className="text-indigo-100 text-xs mt-0.5">
                管理員控制中心 — 密碼驗證閘道
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {supabaseReady ? (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs">
              <Database className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              <div>
                <p className="font-semibold">Supabase 正式連線模式</p>
                <p className="text-emerald-300/80 mt-0.5">
                  已偵測到 Supabase 設定，驗證通過後所有讀寫與 Realtime 監聽將直連資料庫。
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
              <Database className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <div>
                <p className="font-semibold">本機演示模式（未偵測到 Supabase 環境變數）</p>
                <p className="text-amber-300/80 mt-0.5">
                  資料將安全保存於瀏覽器本機儲存空間，所有計分與結算演算法皆正常運作。
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                管理員密碼
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="請輸入 .env.local 設定的管理員密碼"
                  className="w-full pl-10 pr-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                />
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm transition shadow-lg shadow-indigo-600/20"
            >
              <KeyRound className="w-4 h-4" />
              {loading ? "驗證中..." : "進入管理後台"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
