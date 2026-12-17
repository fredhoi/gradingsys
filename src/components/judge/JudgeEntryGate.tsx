"use client";

import React, { useState } from "react";
import Link from "next/link";
import { KeyRound, Star, ArrowRight, Sparkles, ArrowLeft } from "lucide-react";
import { isSupabaseConfigured } from "./judgeClient";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";

interface JudgeEntryGateProps {
  initialCode?: string;
  onEnter: (judgeCode: string) => void;
}

const QUICK_CODES = ["Judge-01", "Judge-02", "Judge-03"];

export function JudgeEntryGate({
  initialCode = "",
  onEnter,
}: JudgeEntryGateProps) {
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
    <div className="min-h-dvh flex flex-col justify-center pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))] pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))] bg-[radial-gradient(ellipse_at_top,_#FFFBEB_0%,_var(--surface-canvas)_70%)] text-[var(--ink-primary)]">
      <div className="w-full max-w-md mx-auto space-y-5">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors py-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>返回首頁入口</span>
          </Link>
        </div>

        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[var(--judge-accent)] shadow-md shadow-amber-500/25">
            <Star
              className="w-7 h-7 text-[var(--judge-on-accent)] fill-current"
              aria-hidden="true"
            />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--ink-primary)]">
            才藝比賽評審端
          </h1>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            請輸入您的專屬評審代碼，或透過管理員發送的專屬連結進入評分。
          </p>
        </div>

        <div className="bg-[var(--surface-elevated)] text-[var(--ink-primary)] rounded-3xl shadow-xl p-6 border border-[var(--border-default)] space-y-5">
          {!supabaseReady && (
            <Alert variant="warning">
              <span className="inline-flex items-start gap-1.5">
                <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Demo 模式：未偵測到 Supabase 設定，評分資料將安全暫存於本機瀏覽器。
                </span>
              </span>
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="judge-code-input"
                className="block text-sm font-semibold text-[var(--ink-primary)] mb-1.5"
              >
                評審代碼（Access Code）
              </label>
              <div className="relative">
                <KeyRound
                  className="w-5 h-5 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="judge-code-input"
                  type="text"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    if (error) setError("");
                  }}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? "judge-code-error" : undefined}
                  placeholder="例如：Judge-01"
                  enterKeyHint="go"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  autoCapitalize="characters"
                  className="w-full min-h-[48px] pl-11 pr-4 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-strong)] text-base font-semibold text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--judge-accent)] focus:border-[var(--judge-accent)] transition-colors"
                />
              </div>
              {error && (
                <p
                  id="judge-code-error"
                  role="alert"
                  className="mt-1.5 text-xs font-semibold text-rose-700"
                >
                  {error}
                </p>
              )}
            </div>

            <Button
              type="submit"
              variant="judge"
              size="lg"
              className="w-full font-bold"
            >
              <span>進入評分系統</span>
              <ArrowRight className="w-5 h-5" aria-hidden="true" />
            </Button>
          </form>

          {!supabaseReady && (
            <div className="pt-4 border-t border-[var(--border-subtle)] space-y-2.5">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">
                快速體驗評審身分：
              </p>
              <div className="flex flex-wrap gap-2">
                {QUICK_CODES.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onEnter(preset)}
                    className="min-h-[44px] px-4 py-2 rounded-full bg-[var(--surface-subtle)] hover:bg-[var(--judge-accent-soft)] hover:text-[var(--judge-accent-ink)] text-xs font-bold font-mono text-[var(--ink-primary)] border border-[var(--border-default)] transition-colors"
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
