"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  Lock,
  KeyRound,
  Database,
  Eye,
  EyeOff,
  ArrowLeft,
} from "lucide-react";
import {
  isSupabaseConfigured,
  loginAdminWithPassword,
  type AdminSession,
} from "./supabaseAdminClient";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";

interface AdminLoginGateProps {
  onAuthenticated: (session: AdminSession) => void;
}

export function AdminLoginGate({ onAuthenticated }: AdminLoginGateProps) {
  const supabaseReady = isSupabaseConfigured();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--surface-elevated)_0%,_var(--surface-canvas)_75%)] text-[var(--ink-primary)] flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-4">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors py-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>返回首頁入口</span>
          </Link>
        </div>

        <div className="w-full bg-[var(--surface-elevated)] border border-[var(--border-default)] rounded-3xl shadow-xl overflow-hidden">
          <div className="bg-[var(--surface-inverse)] px-6 py-6 text-[var(--ink-inverse)]">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-[var(--brand-accent)] flex items-center justify-center shadow-lg shadow-[#E85D2A]/25 shrink-0">
                <ShieldCheck className="w-6 h-6 text-white" aria-hidden="true" />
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
              <Alert variant="success" title="Supabase 正式連線模式">
                <span className="inline-flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  已偵測到 Supabase 設定，驗證通過後所有讀寫與 Realtime 監聽將直連資料庫。
                </span>
              </Alert>
            ) : (
              <Alert variant="warning" title="本機演示模式（未偵測到 Supabase 環境變數）">
                資料將安全保存於瀏覽器本機儲存空間，所有計分與結算演算法皆正常運作。
              </Alert>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor="admin-password-input"
                  className="block text-sm font-semibold text-[var(--ink-primary)] mb-1.5"
                >
                  管理員密碼
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-password-input"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? "admin-login-error" : undefined}
                    placeholder="請輸入 .env.local 設定的管理員密碼"
                    className="w-full min-h-[48px] pl-10 pr-12 py-2.5 bg-[var(--surface-subtle)] border border-[var(--border-default)] rounded-xl text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)] focus:border-transparent transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "隱藏密碼" : "顯示密碼"}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-muted)] transition-colors"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {error && (
                <Alert variant="danger" id="admin-login-error">
                  {error}
                </Alert>
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                pill
                loading={loading}
                className="w-full shadow-md shadow-[#E85D2A]/20"
              >
                {!loading && <KeyRound className="w-4 h-4" aria-hidden="true" />}
                <span>{loading ? "驗證中..." : "進入管理後台"}</span>
              </Button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
