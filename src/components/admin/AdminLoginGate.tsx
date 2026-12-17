"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  Lock,
  KeyRound,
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
    <div className="min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)] flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm space-y-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors py-1"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>返回首頁</span>
        </Link>

        <div className="w-full bg-[var(--surface-elevated)] border border-[var(--border-default)] rounded-3xl shadow-lg p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--surface-inverse)] text-[var(--brand-accent)] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-lg font-extrabold tracking-tight text-[var(--ink-primary)]">
                  管理端登入
                </h1>
                <p className="text-xs text-[var(--ink-muted)]">
                  才藝比賽實時評分系統
                </p>
              </div>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                supabaseReady
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-amber-50 border-amber-200 text-amber-800"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  supabaseReady ? "bg-emerald-500" : "bg-amber-500"
                }`}
                aria-hidden="true"
              />
              {supabaseReady ? "正式連線" : "演示模式"}
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="admin-password-input"
                className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5"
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
                  placeholder="輸入管理員密碼"
                  className="w-full min-h-[46px] pl-10 pr-12 py-2 bg-[var(--surface-subtle)] border border-[var(--border-default)] rounded-xl text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)] focus:border-transparent transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "隱藏密碼" : "顯示密碼"}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-muted)] transition-colors"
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
              className="w-full"
            >
              {!loading && <KeyRound className="w-4 h-4" aria-hidden="true" />}
              <span>{loading ? "驗證中..." : "進入管理後台"}</span>
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
