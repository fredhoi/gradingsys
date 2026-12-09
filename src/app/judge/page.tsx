import React, { Suspense } from "react";
import { JudgeWorkspace } from "@/components/judge/JudgeWorkspace";

export default function JudgePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm font-medium">
          載入評審介面中...
        </div>
      }
    >
      <JudgeWorkspace />
    </Suspense>
  );
}
