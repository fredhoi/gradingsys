import Link from "next/link";
import {
  ShieldCheck,
  Star,
  ArrowRight,
  Trophy,
  Radio,
  Lock,
  Layers,
  CheckCircle2,
} from "lucide-react";

const PILLARS = [
  {
    icon: Layers,
    label: "多組別獨立隔離",
    iconClass: "text-[var(--brand-accent)]",
  },
  {
    icon: Lock,
    label: "單次送出即鎖定",
    iconClass: "text-emerald-600",
  },
  {
    icon: Radio,
    label: "雙端即時同步結算",
    iconClass: "text-amber-600",
  },
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--surface-elevated)_0%,_var(--surface-canvas)_70%)] text-[var(--ink-primary)] flex flex-col justify-center px-4 py-12 sm:px-6 lg:px-8">
      <div className="w-full max-w-4xl mx-auto space-y-10">
        {/* Editorial Stage Header */}
        <header className="text-center space-y-5">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[var(--surface-elevated)] border border-[var(--border-default)] text-[var(--ink-primary)] text-xs sm:text-sm font-semibold shadow-2xs">
            <Trophy
              className="w-4 h-4 text-[var(--brand-accent)]"
              aria-hidden="true"
            />
            <span>多組別才藝比賽實時評分系統</span>
          </div>

          <div className="space-y-3">
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[var(--ink-primary)] leading-tight text-balance">
              公正、即時、零誤判的現場評分中樞
            </h1>
            <p className="text-sm sm:text-base text-[var(--ink-secondary)] max-w-2xl mx-auto leading-relaxed">
              從多組別賽制配置、評審 QR Code 派發到手機端即時評分與去極值自動結算，請依您的現場身分選擇對應操作入口。
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {PILLARS.map(({ icon: Icon, label, iconClass }) => (
              <span
                key={label}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--surface-elevated)] border border-[var(--border-default)] text-xs font-semibold text-[var(--ink-secondary)] shadow-2xs"
              >
                <Icon className={`w-3.5 h-3.5 ${iconClass}`} aria-hidden="true" />
                {label}
              </span>
            ))}
          </div>
        </header>

        {/* Role Gateway Cards */}
        <section
          aria-label="選擇操作入口"
          className="grid grid-cols-1 md:grid-cols-2 gap-6"
        >
          {/* Admin Console Entry */}
          <Link
            href="/admin"
            className="group relative flex flex-col justify-between rounded-3xl border border-[var(--border-default)] bg-[var(--surface-elevated)] p-7 sm:p-8 shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-[var(--brand-accent)] hover:shadow-xl focus-visible:outline-2 focus-visible:outline-[var(--brand-accent)]"
          >
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex h-13 w-13 items-center justify-center rounded-2xl bg-[var(--surface-inverse)] text-[var(--brand-accent)] shadow-sm">
                  <ShieldCheck className="h-6 w-6" aria-hidden="true" />
                </div>
                <span className="px-3 py-1 rounded-full bg-[var(--brand-accent-soft)] text-[var(--brand-accent-ink)] text-xs font-bold tracking-wide">
                  Admin Console
                </span>
              </div>

              <div className="space-y-2">
                <h2 className="text-2xl font-extrabold tracking-tight text-[var(--ink-primary)]">
                  進入管理端
                </h2>
                <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                  建立多組別賽事、設定統一權重標準、派發全場評審立牌、管理行政加減分與一鍵即時結算。
                </p>
              </div>

              <ul className="space-y-1.5 text-xs text-[var(--ink-muted)] pt-1">
                <li className="flex items-center gap-2">
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-[var(--brand-accent)] shrink-0"
                    aria-hidden="true"
                  />
                  <span>CSV 批次匯入與多組別永久保存</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-[var(--brand-accent)] shrink-0"
                    aria-hidden="true"
                  />
                  <span>即時進度矩陣、去極值結算與 Google Sheets 同步</span>
                </li>
              </ul>
            </div>

            <div className="mt-7 pt-5 border-t border-[var(--border-subtle)] flex items-center justify-between text-sm font-bold text-[var(--brand-accent)] group-hover:text-[var(--brand-accent-hover)]">
              <span>前往管理後台</span>
              <span className="inline-flex items-center gap-1 font-mono text-xs px-2.5 py-1 rounded-full bg-[var(--brand-accent-soft)] text-[var(--brand-accent-ink)]">
                /admin
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </span>
            </div>
          </Link>

          {/* Judge Mobile Entry */}
          <Link
            href="/judge"
            className="group relative flex flex-col justify-between rounded-3xl border border-[var(--border-default)] bg-[var(--surface-elevated)] p-7 sm:p-8 shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-[var(--judge-accent)] hover:shadow-xl focus-visible:outline-2 focus-visible:outline-[var(--judge-accent)]"
          >
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex h-13 w-13 items-center justify-center rounded-2xl bg-[var(--judge-accent)] text-[var(--judge-on-accent)] shadow-sm">
                  <Star
                    className="h-6 w-6 fill-current"
                    aria-hidden="true"
                  />
                </div>
                <span className="px-3 py-1 rounded-full bg-[var(--judge-accent-soft)] text-[var(--judge-accent-ink)] text-xs font-bold tracking-wide">
                  Judge Mobile
                </span>
              </div>

              <div className="space-y-2">
                <h2 className="text-2xl font-extrabold tracking-tight text-[var(--ink-primary)]">
                  進入評審端
                </h2>
                <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                  掃描專屬 QR Code 或輸入評審代碼登入，依即時賽程自動同步目前組別並完成觸控評分。
                </p>
              </div>

              <ul className="space-y-1.5 text-xs text-[var(--ink-muted)] pt-1">
                <li className="flex items-center gap-2">
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-amber-600 shrink-0"
                    aria-hidden="true"
                  />
                  <span>頂部特大高對比防呆橫幅，杜絕誤評組別</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-amber-600 shrink-0"
                    aria-hidden="true"
                  />
                  <span>亮／暗雙主題切換與二次確認鎖定機制</span>
                </li>
              </ul>
            </div>

            <div className="mt-7 pt-5 border-t border-[var(--border-subtle)] flex items-center justify-between text-sm font-bold text-[var(--judge-accent-ink)] group-hover:text-amber-800">
              <span>前往評審介面</span>
              <span className="inline-flex items-center gap-1 font-mono text-xs px-2.5 py-1 rounded-full bg-[var(--judge-accent-soft)] text-[var(--judge-accent-ink)]">
                /judge
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </span>
            </div>
          </Link>
        </section>
      </div>
    </main>
  );
}
