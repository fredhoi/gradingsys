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
    <div className="min-h-screen bg-[#EFEAE6] text-[#1A1A1A] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-[#E7DFD8] rounded-3xl shadow-xl overflow-hidden">
        <div className="bg-[#0D0D0D] px-6 py-6 text-white">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#E85D2A] flex items-center justify-center shadow-lg shadow-[#E85D2A]/30">
              <ShieldCheck className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white tracking-tight">
                才藝比賽實時評分系統
              </h1>
              <p className="text-zinc-400 text-xs mt-0.5">
                管理員控制中心 — 密碼驗證閘道
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {supabaseReady ? (
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs">
              <Database className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <div>
                <p className="font-semibold">Supabase 正式連線模式</p>
                <p className="text-emerald-700 mt-0.5">
                  已偵測到 Supabase 設定，驗證通過後所有讀寫與 Realtime 監聽將直連資料庫。
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
              <Database className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <div>
                <p className="font-semibold">本機演示模式（未偵測到 Supabase 環境變數）</p>
                <p className="text-amber-700 mt-0.5">
                  資料將安全保存於瀏覽器本機儲存空間，所有計分與結算演算法皆正常運作。
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#1A1A1A] mb-1.5">
                管理員密碼
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#8C847D] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="請輸入 .env.local 設定的管理員密碼"
                  className="w-full pl-10 pr-4 py-2.5 bg-[#FAF7F5] border border-[#E7DFD8] rounded-full text-sm text-[#1A1A1A] placeholder:text-[#9A928B] focus:outline-none focus:ring-2 focus:ring-[#E85D2A] focus:border-transparent"
                />
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-full bg-[#E85D2A] hover:bg-[#D14D1D] disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm transition shadow-md shadow-[#E85D2A]/25 cursor-pointer"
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
