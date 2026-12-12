import Link from "next/link";
import {
  ShieldCheck,
  Star,
  ArrowRight,
  Trophy,
  Radio,
  Lock,
  Layers,
} from "lucide-react";

export default function HomePage() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-[#EFEAE6] via-[#FAF7F5] to-[#FFFFFF] text-[#1A1A1A] flex items-center justify-center px-4 py-10 sm:p-8">
      <div className="w-full max-w-4xl space-y-8">
        <header className="text-center space-y-4">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white border border-[#E7DFD8] text-[#1A1A1A] text-xs sm:text-sm font-semibold shadow-xs">
            <Trophy className="w-4 h-4 text-[#E85D2A]" />
            <span>多組別才藝比賽實時評分系統</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#1A1A1A]">
            選擇操作入口
          </h1>

          <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-medium text-[#6B6560]">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/80 border border-[#E7DFD8]">
              <Layers className="w-3.5 h-3.5 text-[#E85D2A]" />
              多組別隔離
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/80 border border-[#E7DFD8]">
              <Lock className="w-3.5 h-3.5 text-[#16A34A]" />
              單次送出鎖定
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/80 border border-[#E7DFD8]">
              <Radio className="w-3.5 h-3.5 text-[#D97706]" />
              即時雙端同步
            </span>
          </div>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <Link
            href="/admin"
            className="group relative flex flex-col justify-between rounded-3xl border border-[#E7DFD8] bg-white p-7 shadow-sm transition-all duration-200 hover:border-[#E85D2A] hover:shadow-lg hover:-translate-y-0.5"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0D0D0D] text-[#E85D2A] shadow-sm">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <span className="px-3 py-1 rounded-full bg-[#FFEDD5] text-[#C2410C] text-xs font-bold">
                  Admin Console
                </span>
              </div>
              <div>
                <h2 className="text-2xl font-extrabold text-[#1A1A1A]">
                  進入管理端
                </h2>
                <p className="mt-1.5 text-sm text-[#6B6560] leading-relaxed">
                  建立組別與評分標準、派發全場評審、管理行政加分與即時結算。
                </p>
              </div>
            </div>
            <div className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-[#E85D2A] group-hover:text-[#D14D1D]">
              <span>前往 /admin</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </Link>

          <Link
            href="/judge"
            className="group relative flex flex-col justify-between rounded-3xl border border-[#E7DFD8] bg-white p-7 shadow-sm transition-all duration-200 hover:border-[#FFB300] hover:shadow-lg hover:-translate-y-0.5"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFB300] text-[#111827] shadow-sm">
                  <Star className="h-6 w-6 fill-[#111827]" />
                </div>
                <span className="px-3 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] text-xs font-bold">
                  Judge Mobile
                </span>
              </div>
              <div>
                <h2 className="text-2xl font-extrabold text-[#1A1A1A]">
                  進入評審端
                </h2>
                <p className="mt-1.5 text-sm text-[#6B6560] leading-relaxed">
                  使用專屬連結或評審代碼登入，依即時賽程自動進入並送出評分。
                </p>
              </div>
            </div>
            <div className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-[#B45309] group-hover:text-[#92400E]">
              <span>前往 /judge</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </Link>
        </div>
      </div>
    </main>
  );
}
