import Link from "next/link";
import { ShieldCheck, ClipboardCheck, ArrowRight, Trophy } from "lucide-react";

export default function HomePage() {
  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-3xl space-y-8">
        <header className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 text-sm font-medium">
            <Trophy className="w-4 h-4" />
            <span>多組別才藝比賽實時評分系統</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
            請選擇操作入口
          </h1>
          <p className="text-slate-400 text-sm sm:text-base max-w-xl mx-auto">
            管理員可進行多組別 CSV 匯入、統一權重設定、匿名評審派發與即時結算；評審可透過手機或平板進行實時評分與鎖定。
          </p>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <Link
            href="/admin"
            className="group relative flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-7 shadow-xl transition-all hover:border-indigo-500/60 hover:bg-slate-900 hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <div className="space-y-4">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-400 ring-1 ring-indigo-500/30">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-white">進入管理端</h2>
                <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
                  建立與切換比賽組別、設定統一評分權重、派發匿名評審並即時監控結算。
                </p>
              </div>
            </div>
            <div className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-indigo-400 group-hover:text-indigo-300">
              <span>前往 /admin</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </Link>

          <Link
            href="/judge"
            className="group relative flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-7 shadow-xl transition-all hover:border-emerald-500/60 hover:bg-slate-900 hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <div className="space-y-4">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/30">
                <ClipboardCheck className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-white">進入評審端</h2>
                <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
                  輸入評審通行碼或透過專屬連結進入，檢視待評名單並提交加權評分。
                </p>
              </div>
            </div>
            <div className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-emerald-400 group-hover:text-emerald-300">
              <span>前往 /judge</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </Link>
        </div>
      </div>
    </main>
  );
}
